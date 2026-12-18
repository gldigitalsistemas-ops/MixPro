"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Download, FileArchive, Headphones, Music2, Pause, Play, RotateCcw, Upload, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ProgressBar } from "@/components/ui/misc";
import { useToast } from "@/components/ui/toast";
import { useAccountCtx } from "@/components/account/account-provider";
import { NeedLoginError, NoCreditsError, OfflineError } from "@/lib/account";
import { cn, formatDuration } from "@/lib/cn";
import { isPhone } from "@/lib/device";
import { beginTask, reportError } from "@/lib/error-log";
import { MediaLoadError, loadMedia } from "@/lib/media/load";
import { exportAudio } from "@/lib/media/export";
import { resample } from "@/lib/dsp/resample";
import { track as trackEvent } from "@/lib/track";
import { keepAwake } from "@/lib/wake-lock";
import { downloadBlob } from "@/lib/download";
import { fnv36 } from "@/lib/hash";
import { SR, STEMS } from "@/lib/vs/demucs";
import { mixdown, wavBlob, zipBlob, type TrackData, type TrackMix } from "@/lib/vs/export";
import { VSPlayer } from "@/lib/vs/player";
import { SeparateAbort, separateStems, type SeparateProgress } from "@/lib/vs/separate";
import { clearVS, loadVS, peekVS, saveVS } from "@/lib/vs/store";
import { clickTrack, trackBeats, type Beats } from "@/lib/vs/tempo";
import { loadPremiumStems, loadStemsJob, PREMIUM_IDS, separateOnServer, stemsJob } from "@/lib/vs/server";
import { markVSJobOpened, rememberVSJob, unopenedVSJobs } from "@/lib/vs/pending";
import { isLocalProjectId, LOCAL_RETENTION_DAYS } from "@/lib/projects/rules";
import Link from "next/link";
import { projectState } from "@/lib/premium/client";
import { useRouter, useSearchParams } from "next/navigation";
import { ToolError } from "@/lib/tools/client";
import { DEFAULT_TOOL_COSTS, parseToolCosts, type ToolCosts } from "@mixpro/contracts";
import { supabaseBrowser } from "@/lib/supabase/client";

const PREVIEW_S = 20;
// 10 min: pistas + IA ficam abaixo de ~3 GB num computador de 8 GB (15 min passava de 3,5 GB)
const MAX_MINUTES = 10;
/**
 * A IA de separação usa ~2,6 GB de memória por bloco (medido): o navegador do celular fecha a
 * página bem antes disso. No celular, só abrir VS já separados; separar, no computador.
 */
const canSeparateHere = () => {
  if (typeof navigator === "undefined") return true;
  if (isPhone()) return false;
  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  // a separação usa ~3,5–4 GB no pico (medido com música real de 6,5 min): só com 8 GB ou mais
  return mem === undefined || mem >= 8;
};
const ISOLATION_FLAG = "mixpro.vs-isolation";

const LABELS: Record<string, string> = {
  vocals: "Voz",
  drums: "Bateria",
  bass: "Baixo",
  other: "Instrumentos",
  click: "Clique",
  voz: "Voz",
  bateria: "Bateria",
  baixo: "Baixo",
  guitarra: "Guitarra",
  violao: "Violão",
  teclado: "Teclado",
  outros: "Outros",
};
/** Ordem na tela: VS básico (4 faixas) ou VS Premium (7 faixas), sempre com o clique no fim. */
const orderOf = (ids: readonly string[]) =>
  ids.includes("voz") ? [...PREMIUM_IDS.filter((x) => ids.includes(x)), "click"] : ["vocals", "drums", "bass", "other", "click"];
const freshMix = (ids: readonly string[]) => Object.fromEntries(orderOf(ids).map((id) => [id, { ...DEFAULT_MIX }]));
const DEFAULT_MIX: TrackMix = { volume: 1, pan: 0, mute: false, solo: false };

type Phase =
  | { kind: "idle" }
  | { kind: "decoding"; progress: number }
  | { kind: "separating"; p: SeparateProgress; seconds: number; eta?: number }
  | { kind: "server"; label: string; progress: number }
  | { kind: "ready" };

const baseName = (name: string) => name.replace(/\.[^.]+$/, "").slice(0, 60) || "musica";

/** Andamento pela metade, em dobro e mudança do tempo 1 (quando a detecção erra o compasso). */
function halfTime(b: Beats): Beats {
  return { bpm: Math.round(b.bpm / 2), beats: b.beats.filter((_, i) => i % 2 === b.downbeat % 2), downbeat: Math.floor(b.downbeat / 2) };
}
function doubleTime(b: Beats): Beats {
  const beats: number[] = [];
  b.beats.forEach((t, i) => {
    beats.push(t);
    if (i + 1 < b.beats.length) beats.push((t + b.beats[i + 1]) / 2);
  });
  return { bpm: Math.round(b.bpm * 2), beats, downbeat: b.downbeat * 2 };
}

export function VSStudio() {
  const toast = useToast();
  const { spend, requireLogin, showNoCredits, refresh } = useAccountCtx();
  const inputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const [name, setName] = useState("");
  const [fileKey, setFileKey] = useState("");
  const [stems, setStems] = useState<Int16Array[][] | null>(null);
  const [ids, setIds] = useState<string[]>([...STEMS]);
  const [beats, setBeats] = useState<Beats | null>(null);
  const [mix, setMix] = useState<Record<string, TrackMix>>(() => freshMix(STEMS));
  const [from, setFrom] = useState(0);
  const [paid, setPaid] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [saved, setSaved] = useState<{ id: string; name: string; savedAt: number } | null>(null);
  /** Separação que ficou rodando no servidor (a pessoa saiu antes de terminar). */
  const [serverJob, setServerJob] = useState<{ jobId: string; name: string; ready: boolean } | null>(null);
  const [isolated] = useState(() => typeof window !== "undefined" && window.crossOriginIsolated);
  const [costs, setCosts] = useState<ToolCosts>(DEFAULT_TOOL_COSTS);
  useEffect(() => {
    void supabaseBrowser()
      .from("system_settings")
      .select("value")
      .eq("key", "tool_credit_costs")
      .maybeSingle()
      .then(({ data }) => data && setCosts(parseToolCosts(data.value)));
  }, []);

  // várias threads só com a página isolada (cabeçalhos COOP/COEP desta rota): ao chegar por um
  // link interno, recarrega uma vez para ativar
  useEffect(() => {
    if (window.crossOriginIsolated) return;
    try {
      if (sessionStorage.getItem(ISOLATION_FLAG)) return;
      sessionStorage.setItem(ISOLATION_FLAG, "1");
      window.location.reload();
    } catch {}
  }, []);

  useEffect(() => {
    void peekVS().then(setSaved);
    // separação que ficou no servidor quando a pessoa saiu: oferece abrir (ou avisa que ainda está rodando)
    const pending = unopenedVSJobs()[0];
    if (pending)
      void stemsJob(pending.jobId).then((j) => {
        if (!j || j.status === "failed" || j.status === "expired" || (j.status === "done" && !j.outputs?.length)) markVSJobOpened(pending.jobId);
        else setServerJob({ jobId: pending.jobId, name: pending.name, ready: j.status === "done" });
      });
  }, []);

  // VS Premium pago: abre as 7 faixas do projeto (/vs?projeto=<id>)
  const search = useSearchParams();
  const router = useRouter();
  const projectParam = search.get("projeto");
  const openParam = search.get("abrir");
  const jobParam = search.get("job");
  useEffect(() => {
    if (isLocalProjectId(openParam)) void restore(openParam);
    else if (jobParam && /^[0-9a-f-]{36}$/.test(jobParam)) void openJob(jobParam);
    else return;
    router.replace("/vs");
  }, [openParam, jobParam]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!projectParam || !/^[0-9a-f-]{36}$/.test(projectParam)) return;
    let alive = true;
    (async () => {
      try {
        const st = await projectState(projectParam);
        if (!st.final || st.final.status !== "done") {
          router.replace(`/premium/${projectParam}`);
          return;
        }
        if (!alive) return;
        setPhase({ kind: "server", label: "Abrindo as 7 faixas…", progress: 0 });
        const r = await loadPremiumStems(st.final.outputs, (v) => alive && setPhase({ kind: "server", label: "Abrindo as 7 faixas…", progress: v * 100 }));
        if (!alive) return;
        await finish({ name: st.project.title || "VS Premium", size: 0, lastModified: Date.parse(st.project.expiresAt) }, r.stems, "premium", 0, r.ids);
      } catch (e) {
        if (alive) {
          toast.error((e as Error).message);
          setPhase({ kind: "idle" });
        }
      }
    })();
    return () => {
      alive = false;
    };
  }, [projectParam]); // eslint-disable-line react-hooks/exhaustive-deps


  const player = useMemo(() => new VSPlayer(), []);
  useEffect(() => () => player.dispose(), [player]);
  const playing = useSyncExternalStore(
    (cb) => player.subscribe(cb),
    () => player.playing,
    () => false,
  );
  const [now, setNow] = useState(0);
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    const tick = () => {
      setNow(player.currentTime());
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, player]);

  const length = stems?.[0][0].length ?? 0;
  const duration = length / SR;
  const click = useMemo(() => (beats && length ? clickTrack(beats, length, SR) : null), [beats, length]);
  const tracks = useMemo<TrackData[]>(() => {
    if (!stems || !click) return [];
    const byId: Record<string, TrackData> = Object.fromEntries(
      ids.map((s, i) => [s, { id: s, label: LABELS[s] ?? s, left: stems[i][0], right: stems[i][1] }]),
    );
    byId.click = { id: "click", label: `${LABELS.click} (${beats?.bpm} BPM)`, left: click, right: click };
    return orderOf(ids).filter((id) => byId[id]).map((id) => byId[id]);
  }, [stems, click, beats?.bpm, ids]);

  // prévia: recarrega o trecho quando muda a música, o trecho ou o clique
  useEffect(() => {
    if (!tracks.length) return;
    player.load(tracks, SR, from, PREVIEW_S, mix);
  }, [tracks, from]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    player.setMix(mix);
  }, [mix, player]);

  const setTrack = (id: string, patch: Partial<TrackMix>) => setMix((m) => ({ ...m, [id]: { ...m[id], ...patch } }));
  const applyPreset = (p: "palco" | "playback" | "so-clique" | "tudo") =>
    setMix(() => {
      const m: Record<string, TrackMix> = freshMix(ids);
      const voice = ids.includes("voz") ? "voz" : "vocals";
      if (p === "palco") {
        m.click.pan = -1;
        for (const id of ids) m[id].pan = 1;
      } else if (p === "playback") {
        m[voice].mute = true;
      } else if (p === "so-clique") {
        m.click.solo = true;
      }
      if (p !== "palco" && p !== "so-clique") m.click.mute = true;
      return m;
    });

  /** Pistas prontas (do servidor ou do aparelho): detecta as batidas, mostra e guarda no aparelho. */
  async function finish(file: { name: string; size: number; lastModified: number }, separated: Int16Array[][], via: "servidor" | "aparelho" | "premium", threads: number, stemIds: string[] = [...STEMS]) {
    const seconds = separated[0][0].length / SR;
    // batidas: pela bateria separada (mais limpa); sem bateria, pela soma das pistas (= a música)
    const drums = separated[Math.max(0, stemIds.indexOf(stemIds.includes("bateria") ? "bateria" : "drums"))];
    const dm = new Float32Array(drums[0].length);
    let energy = 0;
    for (let i = 0; i < dm.length; i++) {
      dm[i] = (drums[0][i] + drums[1][i]) / 65536;
      energy += dm[i] * dm[i];
    }
    if (Math.sqrt(energy / Math.max(1, dm.length)) <= 0.01) {
      for (let i = 0; i < dm.length; i++) {
        let v = 0;
        for (const st of separated) v += st[0][i] + st[1][i];
        dm[i] = v / 65536;
      }
    }
    const b = trackBeats(dm, SR);
    const key = fnv36(`${file.name}|${file.size}|${file.lastModified}`);
    setName(file.name);
    setFileKey(key);
    setIds(stemIds);
    setMix(freshMix(stemIds));
    setStems(separated);
    setBeats(b);
    // no servidor os créditos já foram cobrados na entrega: baixar as pistas não cobra de novo
    if (via !== "aparelho") setPaid(key);
    setFrom(Math.max(0, Math.min(seconds - PREVIEW_S, seconds * 0.3)));
    setPhase({ kind: "ready" });
    trackEvent("vs_separated", { seconds: Math.round(seconds), threads, bpm: b.bpm, via });
    const r = await saveVS({ name: file.name, key, savedAt: Date.now(), sampleRate: SR, beats: b, stems: separated, paid: via !== "aparelho", ids: stemIds });
    if ("error" in r) {
      reportError("vs-salvar", r.error, { severity: "aviso", context: { segundos: Math.round(seconds) } });
      toast.info("Não deu para salvar este VS no aparelho (pouco espaço). Baixe as pistas antes de sair.");
    } else setSaved({ id: r.id, name: file.name, savedAt: Date.now() });
  }

  /** Padrão: separa no servidor (qualquer aparelho). Se o servidor estiver fora do ar, usa o computador. */
  async function open(file: File) {
    if (phase.kind === "decoding" || phase.kind === "separating" || phase.kind === "server") return;
    if (!(await requireLogin("Entre na sua conta para criar o seu VS. A separação roda no servidor do Mix Pro."))) return;
    player.pause();
    const endTask = beginTask("vs", "separar as pistas do VS no servidor", { tamanho_mb: Math.round(file.size / 1e6), tipo: file.type });
    const release = await keepAwake();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    let fallback = false;
    try {
      setPhase({ kind: "server", label: "Preparando…", progress: 0 });
      let jobId: string | null = null;
      const res = await separateOnServer(file, MAX_MINUTES * 60, (label, progress) => setPhase({ kind: "server", label, progress }), ctrl.signal, (id) => {
        // já na fila: termina mesmo se a pessoa sair; ao voltar, o VS oferece abrir
        jobId = id;
        rememberVSJob(id, file.name);
      });
      void refresh();
      await finish(file, res.stems, "servidor", 0);
      if (jobId) markVSJobOpened(jobId);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        setPhase(stems ? { kind: "ready" } : { kind: "idle" });
        return;
      }
      const code = err instanceof ToolError ? err.code : "";
      if (code === "NEEDS_PURCHASE" || code === "INSUFFICIENT_CREDITS") {
        showNoCredits();
        toast.error((err as Error).message);
      } else if ((code === "TOOL_UNAVAILABLE" || code === "CAPACITY") && canSeparateHere()) {
        fallback = true;
      } else {
        const known = err instanceof ToolError;
        reportError("vs-servidor", err, { severity: known ? "aviso" : "erro", context: { codigo: code, tamanho_mb: Math.round(file.size / 1e6) } });
        toast.error(known ? (err as Error).message : "Não foi possível separar esta música agora. Tente de novo em alguns minutos.");
      }
      if (!fallback) setPhase(stems ? { kind: "ready" } : { kind: "idle" });
    } finally {
      endTask();
      release();
      abortRef.current = null;
    }
    if (fallback) {
      toast.info("O servidor está ocupado agora: vamos separar neste computador.");
      await openOnDevice(file);
    }
  }

  /** Reserva: separa no próprio computador (só com memória suficiente). */
  async function openOnDevice(file: File) {
    if (!canSeparateHere()) {
      toast.error("O servidor está ocupado e este aparelho não tem memória para separar. Tente de novo em alguns minutos.");
      return;
    }
    player.pause();
    const endTask = beginTask("vs", "separar as pistas do VS", { tamanho_mb: Math.round(file.size / 1e6), tipo: file.type });
    const release = await keepAwake();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    try {
      setPhase({ kind: "decoding", progress: 0 });
      const media = await loadMedia(file, (p) => setPhase({ kind: "decoding", progress: p }));
      if (media.duration > MAX_MINUTES * 60) {
        throw new MediaLoadError("too_long", `A música tem mais de ${MAX_MINUTES} minutos. Corte um trecho e tente de novo.`);
      }
      // sem cópias: o áudio decodificado vai direto para o worker (memória é o limite aqui)
      const [l, r] = media.channels.length > 1 ? media.channels : [media.channels[0], media.channels[0]];
      const left = media.sampleRate === SR ? l : resample(l, media.sampleRate, SR);
      const right = media.sampleRate === SR ? (r === l ? l.slice() : r) : resample(r, media.sampleRate, SR);
      const seconds = left.length / SR;
      setPhase({ kind: "separating", p: { stage: "download", value: 0 }, seconds });
      let sepStart = 0;
      const res = await separateStems(
        left,
        right,
        (p) => {
          if (p.stage === "separando" && !sepStart) sepStart = Date.now();
          // tempo que falta, pela média dos blocos já feitos
          const eta = p.stage === "separando" && p.done > 0 ? ((Date.now() - sepStart) / p.done) * (p.total - p.done) / 1000 : undefined;
          setPhase({ kind: "separating", p, seconds, eta });
        },
        ctrl.signal,
      );
      await finish(file, res.stems, "aparelho", res.threads);
    } catch (err) {
      if (err instanceof SeparateAbort) {
        setPhase({ kind: "idle" });
        return;
      }
      const known = err instanceof MediaLoadError;
      reportError("vs", err, { severity: known ? "aviso" : "erro", context: { tamanho_mb: Math.round(file.size / 1e6) } });
      toast.error(known ? (err as Error).message : "Não foi possível separar esta música neste aparelho. Tente no computador ou com um trecho menor.");
      setPhase(stems ? { kind: "ready" } : { kind: "idle" });
    } finally {
      endTask();
      release();
      abortRef.current = null;
    }
  }

  /** Abre uma separação que terminou no servidor depois que a pessoa saiu (créditos já cobrados). */
  async function openJob(jobId: string, name?: string) {
    if (phase.kind === "decoding" || phase.kind === "separating" || phase.kind === "server") return;
    const title = name ?? unopenedVSJobs().find((p) => p.jobId === jobId)?.name ?? "VS separado no servidor";
    setServerJob(null);
    setPhase({ kind: "server", label: "Abrindo as pistas…", progress: 90 });
    try {
      const st = await loadStemsJob(jobId, (label, progress) => setPhase({ kind: "server", label, progress }));
      await finish({ name: title, size: 0, lastModified: parseInt(jobId.replace(/-/g, "").slice(0, 10), 16) }, st, "servidor", 0);
      markVSJobOpened(jobId);
    } catch (e) {
      toast.error(e instanceof ToolError ? e.message : "Não foi possível abrir essa separação agora.");
      setPhase(stems ? { kind: "ready" } : { kind: "idle" });
    }
  }

  async function restore(id?: string) {
    const v = await loadVS(id ?? saved?.id);
    if (!v) return toast.error("Esse VS não está mais salvo neste aparelho.");
    setName(v.name);
    setFileKey(v.key);
    const restoredIds = v.ids ?? [...STEMS];
    setIds(restoredIds);
    setMix(freshMix(restoredIds));
    setStems(v.stems);
    setBeats(v.beats);
    if (v.paid) setPaid(v.key);
    const seconds = v.stems[0][0].length / SR;
    setFrom(Math.max(0, Math.min(seconds - PREVIEW_S, seconds * 0.3)));
    setPhase({ kind: "ready" });
  }

  /** 1 crédito por música separada; depois baixa à vontade (pistas, ZIP, mix). */
  const pay = useCallback(async (): Promise<boolean> => {
    if (paid === fileKey) return true;
    if (!(await requireLogin("Crie sua conta grátis para baixar as pistas. Separar e ouvir é grátis."))) return false;
    try {
      await spend(`vs_${fileKey.padStart(8, "0")}`, "audio");
      setPaid(fileKey);
      return true;
    } catch (err) {
      if (err instanceof NoCreditsError) showNoCredits();
      else if (err instanceof NeedLoginError) void requireLogin("Entre para baixar.");
      else if (err instanceof OfflineError) toast.error("Sem internet para registrar o download. Tente de novo quando a conexão voltar.");
      else {
        reportError("vs-credito", err);
        toast.error("Não foi possível registrar o download. Tente de novo.");
      }
      return false;
    }
  }, [paid, fileKey, requireLogin, spend, showNoCredits, toast]);

  async function download(kind: "zip" | "wav" | "mp3" | string) {
    if (busy || !tracks.length) return;
    if (!(await pay())) return;
    const release = await keepAwake();
    try {
      const base = baseName(name);
      if (kind === "zip") {
        setBusy("Juntando as pistas no ZIP…");
        const files = tracks.map((t) => ({ name: `${base} - ${t.label}.wav`, blob: wavBlob(t.left, t.right, SR) }));
        downloadBlob(await zipBlob(files), `${base} - pistas Mix Pro.zip`);
      } else if (kind === "wav" || kind === "mp3") {
        setBusy("Mixando em estéreo…");
        await new Promise((r) => setTimeout(r, 30));
        const m = mixdown(tracks, mix);
        if (kind === "wav") downloadBlob(wavBlob(m.left, m.right, SR), `${base} - VS Mix Pro.wav`);
        else {
          setBusy("Gerando o MP3…");
          const f = [Float32Array.from(m.left, (v) => v / 32768), Float32Array.from(m.right, (v) => v / 32768)];
          const media = { file: new File([], `${base} - VS.mp3`), sampleRate: SR } as Parameters<typeof exportAudio>[0];
          const out = await exportAudio(media, f, "mp3", () => {});
          downloadBlob(out.blob, `${base} - VS Mix Pro.mp3`);
        }
      } else {
        const t = tracks.find((x) => x.id === kind);
        if (t) downloadBlob(wavBlob(t.left, t.right, SR), `${base} - ${t.label}.wav`);
      }
      trackEvent("vs_download", { kind: ["zip", "wav", "mp3"].includes(kind) ? kind : "pista" });
    } catch (err) {
      reportError("vs-baixar", err, { context: { tipo: kind } });
      toast.error("Não foi possível gerar o arquivo. No celular, baixe as pistas uma a uma.");
    } finally {
      release();
      setBusy(null);
    }
  }

  const accept = "audio/*,video/*,.mp3,.wav,.m4a,.aac,.flac,.ogg,.mp4,.mov";

  // -------------------------------------------------------------- telas
  if (phase.kind === "server") {
    return (
      <Card className="mx-auto flex w-full max-w-xl flex-col gap-3 p-5" aria-live="polite">
        <h1 className="font-display text-xl font-semibold">Criando o seu VS</h1>
        <p className="text-sm">{phase.label}</p>
        <ProgressBar value={phase.progress} label={phase.label} />
        <p className="text-xs text-subtle">
          A separação roda no servidor do Mix Pro: o seu aparelho só envia a música e recebe as pistas. Leva poucos minutos; deixe esta
          tela aberta. Os créditos só são usados quando as pistas ficam prontas.
        </p>
        <Button variant="secondary" size="sm" onClick={() => abortRef.current?.abort()} className="self-start">
          <X className="size-4" /> Cancelar
        </Button>
      </Card>
    );
  }

  if (phase.kind === "decoding" || phase.kind === "separating") {
    const p = phase.kind === "separating" ? phase.p : null;
    const value =
      phase.kind === "decoding" ? phase.progress * 100 : p?.stage === "download" ? p.value * 100 : p?.stage === "separando" ? (p.done / p.total) * 100 : 0;
    const label =
      phase.kind === "decoding"
        ? "Lendo a música…"
        : p?.stage === "download"
          ? `Baixando a IA de separação (só na primeira vez, ~170 MB)… ${Math.round(value)}%`
          : p?.stage === "carregando"
            ? "Preparando a IA…"
            : `Separando voz, bateria, baixo e instrumentos… ${Math.round(value)}%`;
    const eta = phase.kind === "separating" && phase.eta !== undefined ? `Falta cerca de ${formatDuration(Math.max(1, phase.eta))}` : "";
    return (
      <Card className="mx-auto flex w-full max-w-xl flex-col gap-3 p-5" aria-live="polite">
        <h1 className="font-display text-xl font-semibold">Criando o seu VS</h1>
        <p className="text-sm">{label}</p>
        <ProgressBar value={value} label={label} />
        {eta && <p className="text-xs text-muted">{eta}</p>}
        <p className="text-xs text-subtle">
          Tudo acontece no seu aparelho. Mantenha esta tela aberta e não troque de app até terminar.
          {!isolated && " Este navegador está usando só um núcleo do processador: no Chrome ou Edge do computador fica bem mais rápido."}
        </p>
        <Button variant="secondary" size="sm" onClick={() => abortRef.current?.abort()} className="self-start">
          <X className="size-4" /> Cancelar
        </Button>
      </Card>
    );
  }

  if (phase.kind === "idle" || !stems || !beats) {
    return (
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-5">
        <input
          ref={inputRef}
          type="file"
          accept={accept}
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void open(f);
          }}
        />
        <div className="text-center">
          <h1 className="font-display text-3xl font-bold tracking-tight md:text-4xl">
            Crie seu <span className="text-gradient">VS</span> com IA
          </h1>
          <p className="mx-auto mt-2 max-w-lg text-muted">
            Envie uma música: a IA separa voz, bateria, baixo e instrumentos e cria o canal de clique no andamento da música. Você mixa,
            ouve e baixa as pistas para tocar ao vivo.
          </p>
        </div>
        {serverJob && (
          <div className="flex flex-col gap-3 rounded-3xl border border-violet-400/40 bg-primary/10 p-4 sm:flex-row sm:items-center">
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold">
                {serverJob.ready ? `A separação de “${serverJob.name}” ficou pronta.` : `Ainda separando “${serverJob.name}” no servidor.`}
              </span>
              <span className="block text-xs text-muted">
                {serverJob.ready ? "Os créditos já foram usados: abrir não cobra de novo." : "Ela continua mesmo com o app fechado. Volte em alguns minutos."}
              </span>
            </span>
            <span className="flex gap-2">
              {serverJob.ready && (
                <Button size="sm" onClick={() => void openJob(serverJob.jobId, serverJob.name)}>
                  Abrir
                </Button>
              )}
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  if (serverJob.ready) markVSJobOpened(serverJob.jobId);
                  setServerJob(null);
                }}
              >
                {serverJob.ready ? "Agora não" : "Ok"}
              </Button>
            </span>
          </div>
        )}
        {saved && (
          <div className="flex flex-col gap-3 rounded-3xl border border-violet-400/40 bg-primary/10 p-4 sm:flex-row sm:items-center">
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold">Abrir o VS de “{saved.name}”?</span>
              <span className="block text-xs text-muted">
                Já separado e salvo neste aparelho por {LOCAL_RETENTION_DAYS} dias. Todos ficam em{" "}
                <Link href="/projetos" className="underline">
                  Meus projetos
                </Link>
                .
              </span>
            </span>
            <span className="flex gap-2">
              <Button size="sm" onClick={() => void restore()}>
                Abrir
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  void clearVS(saved.id);
                  setSaved(null);
                }}
              >
                Apagar
              </Button>
            </span>
          </div>
        )}
        <button
          type="button"
          onClick={() => {
            if (inputRef.current) {
              inputRef.current.value = "";
              inputRef.current.click();
            }
          }}
          className="flex flex-col items-center gap-3 rounded-3xl border-2 border-dashed border-violet-400/50 p-8 text-center transition hover:bg-primary/10"
        >
          <span className="bg-brand grid size-14 place-items-center rounded-2xl text-white">
            <Upload className="size-6" />
          </span>
          <span className="font-semibold">Escolher música ou áudio</span>
          <span className="text-xs text-muted">MP3, WAV, M4A ou vídeo · até {MAX_MINUTES} minutos</span>
        </button>
        <ul className="grid gap-2 text-sm text-muted sm:grid-cols-2">
          <li>🎤 Voz, 🥁 bateria, 🎸 baixo e 🎹 instrumentos em pistas separadas</li>
          <li>⏱️ Clique gerado no andamento real da música</li>
          <li>🎚️ Mudo, solo, volume e pan de cada pista, ouvindo na hora</li>
          <li>⬇️ Pistas em WAV (ZIP) ou mix estéreo em WAV/MP3</li>
        </ul>
        <p className="text-center text-xs text-subtle">
          A separação roda no servidor do Mix Pro e funciona em qualquer aparelho, inclusive no celular. Usa {costs.stems} créditos por música
          de até 6 minutos (+{costs.stems_extra_6min} a cada 6 minutos a mais), cobrados só quando as pistas ficam prontas. Depois, ouça, mixe e
          baixe as pistas quantas vezes quiser.
        </p>
      </div>
    );
  }

  const anySolo = Object.values(mix).some((m) => m.solo);
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="truncate font-display text-xl font-semibold">{name}</h1>
          <p className="text-xs text-muted">
            {formatDuration(duration)} · {beats.bpm} BPM
          </p>
        </div>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => {
            player.pause();
            setPhase({ kind: "idle" });
          }}
        >
          <RotateCcw className="size-4" /> Outra música
        </Button>
      </div>

      <Card className="flex flex-col gap-3 p-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => player.toggle()}
            aria-label={playing ? "Pausar" : "Tocar"}
            className="bg-brand grid size-12 shrink-0 place-items-center rounded-full text-white"
          >
            {playing ? <Pause className="size-5" /> : <Play className="size-5" />}
          </button>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium">Prévia de {PREVIEW_S} s</p>
            <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
              <div className="bg-brand h-full" style={{ width: `${(now / Math.max(0.01, player.duration)) * 100}%` }} />
            </div>
          </div>
        </div>
        <label className="flex flex-col gap-1 text-xs text-muted">
          Trecho da música: {formatDuration(from)} a {formatDuration(Math.min(duration, from + PREVIEW_S))}
          <input
            type="range"
            min={0}
            max={Math.max(0, duration - PREVIEW_S)}
            step={1}
            value={from}
            onChange={(e) => setFrom(Number(e.target.value))}
            aria-label="Trecho da prévia"
            className="accent-violet-500"
          />
        </label>
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ["tudo", "Tudo"],
              ["playback", "Sem voz (playback)"],
              ["palco", "Palco: clique à esquerda, banda à direita"],
              ["so-clique", "Só o clique"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => applyPreset(id)}
              className="rounded-full border border-border-strong px-3 py-1 text-xs text-muted hover:text-text"
            >
              {label}
            </button>
          ))}
        </div>
      </Card>

      <Card className="divide-y divide-border p-0">
        {tracks.map((t) => {
          const m = mix[t.id];
          const silent = m.mute || (anySolo && !m.solo);
          return (
            <div key={t.id} className={cn("flex flex-col gap-2 p-3 sm:flex-row sm:items-center", silent && "opacity-60")}>
              <div className="flex items-center gap-2 sm:w-44">
                <span className="min-w-0 flex-1 truncate text-sm font-semibold">{t.label}</span>
                <button
                  type="button"
                  aria-pressed={m.mute}
                  aria-label={`Mudo ${t.label}`}
                  onClick={() => setTrack(t.id, { mute: !m.mute })}
                  className={cn("size-8 rounded-lg text-xs font-bold", m.mute ? "bg-red-500/80 text-white" : "border border-border-strong text-muted")}
                >
                  M
                </button>
                <button
                  type="button"
                  aria-pressed={m.solo}
                  aria-label={`Solo ${t.label}`}
                  onClick={() => setTrack(t.id, { solo: !m.solo })}
                  className={cn("size-8 rounded-lg text-xs font-bold", m.solo ? "bg-amber-400 text-black" : "border border-border-strong text-muted")}
                >
                  S
                </button>
              </div>
              <label className="flex flex-1 items-center gap-2 text-xs text-muted">
                Vol
                <input
                  type="range"
                  min={0}
                  max={150}
                  value={Math.round(m.volume * 100)}
                  onChange={(e) => setTrack(t.id, { volume: Number(e.target.value) / 100 })}
                  aria-label={`Volume ${t.label}`}
                  className="flex-1 accent-violet-500"
                />
                <span className="w-9 text-right tabular-nums">{Math.round(m.volume * 100)}%</span>
              </label>
              <label className="flex items-center gap-2 text-xs text-muted sm:w-48">
                <span>E</span>
                <input
                  type="range"
                  min={-100}
                  max={100}
                  value={Math.round(m.pan * 100)}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setTrack(t.id, { pan: Math.abs(v) < 6 ? 0 : v / 100 });
                  }}
                  aria-label={`Pan ${t.label}`}
                  className="flex-1 accent-violet-500"
                />
                <span>D</span>
              </label>
              <button
                type="button"
                onClick={() => download(t.id)}
                disabled={Boolean(busy)}
                aria-label={`Baixar ${t.label}`}
                className="self-start rounded-lg p-2 text-muted hover:bg-white/5 hover:text-text sm:self-center"
              >
                <Download className="size-4" />
              </button>
            </div>
          );
        })}
      </Card>

      <Card className="flex flex-col gap-2 p-4">
        <p className="text-sm font-medium">Clique: {beats.bpm} BPM</p>
        <p className="text-xs text-muted">Se o clique estiver no dobro ou na metade do andamento, ou o tempo forte no lugar errado, ajuste aqui:</p>
        <div className="flex flex-wrap gap-1.5">
          <Button size="sm" variant="secondary" onClick={() => setBeats(halfTime(beats))}>
            ½ andamento
          </Button>
          <Button size="sm" variant="secondary" onClick={() => setBeats(doubleTime(beats))}>
            2× andamento
          </Button>
          <Button size="sm" variant="secondary" onClick={() => setBeats({ ...beats, downbeat: (beats.downbeat + 1) % 4 })}>
            Mudar o tempo 1
          </Button>
        </div>
      </Card>

      <Card className="flex flex-col gap-3 p-4">
        <h2 className="font-display text-lg font-semibold">Baixar</h2>
        {busy ? (
          <p className="text-sm text-muted" aria-live="polite">
            {busy}
          </p>
        ) : (
          <div className="grid gap-2 sm:grid-cols-3">
            <Button onClick={() => download("zip")}>
              <FileArchive className="size-4" /> Todas as pistas (ZIP)
            </Button>
            <Button variant="secondary" onClick={() => download("wav")}>
              <Headphones className="size-4" /> Mix estéreo WAV
            </Button>
            <Button variant="secondary" onClick={() => download("mp3")}>
              <Music2 className="size-4" /> Mix estéreo MP3
            </Button>
          </div>
        )}
        <p className="text-xs text-subtle">
          {paid === fileKey
            ? "Crédito já usado para esta música: baixe quantas versões quiser."
            : "1 crédito por música: depois baixe as pistas e quantas mixagens quiser. O mix estéreo sai com o volume, o pan, o mudo e o solo que você ajustou."}
        </p>
      </Card>
    </div>
  );
}
