/**
 * VS pelo servidor: a música sobe (de vídeo, só o áudio), o serviço pesado separa com a mesma IA
 * (HT-Demucs) e devolve as 4 pistas em M4A (leves para baixar no celular). Aqui elas são
 * decodificadas em 44,1 kHz e viram as pistas do VS. Os créditos são debitados só na entrega.
 */
import { fileDuration, runToolJob, toolUpload, ToolError, type ToolHooks } from "@/lib/tools/client";
import { SR, STEMS } from "./demucs";

/** Nome de cada pista no resultado do serviço (apps/export-service/src/tools.ts). */
const SERVER_NAME: Record<(typeof STEMS)[number], string> = { drums: "bateria", bass: "baixo", other: "instrumentos", vocals: "voz" };

function toInt16(a: Float32Array): Int16Array {
  const out = new Int16Array(a.length);
  for (let i = 0; i < a.length; i++) {
    const v = Math.max(-1, Math.min(1, a[i]));
    out[i] = Math.round(v * 32767);
  }
  return out;
}

async function decode(url: string, signal?: AbortSignal): Promise<[Int16Array, Int16Array]> {
  const res = await fetch(url, { signal });
  if (!res.ok) throw new ToolError("INTERNAL", "Não foi possível baixar as pistas separadas. Tente de novo.");
  const data = await res.arrayBuffer();
  // decodifica já em 44,1 kHz (a taxa do VS)
  const ctx = new OfflineAudioContext(2, 1, SR);
  const buf = await ctx.decodeAudioData(data);
  const l = buf.getChannelData(0);
  const r = buf.numberOfChannels > 1 ? buf.getChannelData(1) : l;
  return [toInt16(l), toInt16(r)];
}

export type ServerStems = { stems: Int16Array[][]; credits: number };

export async function separateOnServer(file: File, maxSeconds: number, onPhase: ToolHooks["onPhase"], signal?: AbortSignal, onQueued?: (jobId: string) => void): Promise<ServerStems> {
  onPhase("Lendo a música…", 0);
  const duration = await fileDuration(file);
  if (!duration) throw new ToolError("UNSUPPORTED_FORMAT", "Não conseguimos ler esse arquivo. Envie em MP3, WAV, M4A ou vídeo.");
  if (duration > maxSeconds) throw new ToolError("TOO_LONG", `A música tem mais de ${Math.round(maxSeconds / 60)} minutos. Corte um trecho e tente de novo.`);
  const blob = await toolUpload(file);
  // o andamento do serviço vai até 95%; o resto é baixar e preparar as pistas aqui
  const res = await runToolJob("stems", { format: "m4a", durations: [Math.ceil(duration * 100) / 100] }, [blob], {
    onPhase: (label, p) => onPhase(label, Math.min(90, p * 0.9)),
    signal,
    onQueued,
  });
  return { stems: await stemsFromOutputs(res.outputs, onPhase, signal), credits: res.credits };
}

/** As 4 pistas de um job "stems" pronto (M4A) em 44,1 kHz, do mesmo tamanho. */
async function stemsFromOutputs(outputs: { name: string; url: string }[], onPhase: ToolHooks["onPhase"], signal?: AbortSignal): Promise<Int16Array[][]> {
  const stems: Int16Array[][] = [];
  for (const [i, s] of STEMS.entries()) {
    const out = outputs.find((o) => o.name.startsWith(`${SERVER_NAME[s]}.`));
    if (!out) throw new ToolError("INTERNAL", "O servidor não devolveu todas as pistas. Tente de novo; nenhum crédito extra será usado.");
    onPhase(`Baixando as pistas (${i + 1} de ${STEMS.length})…`, 90 + (i / STEMS.length) * 10);
    stems.push(await decode(out.url, signal));
  }
  // todas com o mesmo tamanho (o AAC pode variar alguns milissegundos)
  const n = Math.max(...stems.map((s) => s[0].length));
  const even = stems.map((s) =>
    s.map((ch) => {
      if (ch.length === n) return ch;
      const p = new Int16Array(n);
      p.set(ch);
      return p;
    }),
  );
  return even;
}

export type StemsJob = { status: "queued" | "running" | "done" | "failed" | "expired"; progress: number; outputs: { name: string; url: string }[] };

/** Situação de um job de separação (para continuar um VS que ficou separando no servidor). */
export async function stemsJob(jobId: string): Promise<StemsJob | null> {
  const res = await fetch(`/api/tools/jobs/${jobId}`, { cache: "no-store" }).catch(() => null);
  if (!res?.ok) return null;
  return (await res.json().catch(() => null)) as StemsJob | null;
}

/** Abre as pistas de uma separação que terminou no servidor (créditos já cobrados na entrega). */
export async function loadStemsJob(jobId: string, onPhase: ToolHooks["onPhase"], signal?: AbortSignal): Promise<Int16Array[][]> {
  const job = await stemsJob(jobId);
  if (!job) throw new ToolError("INTERNAL", "Não encontramos essa separação. Veja em Meus projetos.");
  if (job.status === "queued" || job.status === "running") throw new ToolError("RUNNING", "A separação ainda está rodando no servidor. Volte em alguns minutos.");
  if (job.status !== "done" || !job.outputs?.length) throw new ToolError("EXPIRED", "As pistas dessa separação não estão mais disponíveis. Separe a música de novo.");
  return stemsFromOutputs(job.outputs, onPhase, signal);
}

/** Ordem e nomes das 7 faixas do VS Premium (saídas "play-<id>.m4a" do serviço). */
export const PREMIUM_IDS = ["voz", "bateria", "baixo", "guitarra", "violao", "teclado", "outros"] as const;

/** Carrega as 7 faixas de um VS Premium entregue (M4A) em 44,1 kHz para o VS. */
export async function loadPremiumStems(outputs: { name: string; url: string }[], onProgress: (v: number) => void, signal?: AbortSignal): Promise<{ ids: string[]; stems: Int16Array[][] }> {
  const ids: string[] = [];
  const stems: Int16Array[][] = [];
  const found = PREMIUM_IDS.map((id) => ({ id, o: outputs.find((x) => x.name === `play-${id}.m4a`) })).filter((x) => x.o);
  if (!found.length) throw new ToolError("INTERNAL", "As faixas deste projeto não estão mais disponíveis.");
  for (const [i, f] of found.entries()) {
    onProgress(i / found.length);
    ids.push(f.id);
    stems.push(await decode(f.o!.url, signal));
  }
  const n = Math.max(...stems.map((s) => s[0].length));
  return {
    ids,
    stems: stems.map((s) =>
      s.map((ch) => {
        if (ch.length === n) return ch;
        const p = new Int16Array(n);
        p.set(ch);
        return p;
      }),
    ),
  };
}
