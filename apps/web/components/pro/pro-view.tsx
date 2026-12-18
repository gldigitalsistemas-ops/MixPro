"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalendarClock, ChevronRight, Headphones, Link2, MessageCircle, Mic2, RotateCcw, Sparkles, Upload } from "lucide-react";
import { useAccountCtx } from "@/components/account/account-provider";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { PageHeader, Segmented, inputCls, textareaCls } from "@/components/ui/form";
import { useToast } from "@/components/ui/toast";
import { supabaseBrowser } from "@/lib/supabase/client";
import { formatDate } from "@/lib/cn";
import { supportUrl } from "@/lib/support";
import { ProStatusBadge } from "./pro-status";
import { ProgressBar } from "@/components/ui/misc";
import { put } from "@/lib/export/server-client";

export type ProKind = "mixagem" | "producao";

type Service = {
  id: string;
  name: string;
  description: string | null;
  price_brl: number;
  delivery_days: number;
  max_revisions: number;
  max_stems: number;
};
type Order = { id: string; project_name: string; status: string; created_at: string; service_id: string };

const brl = (v: number) => Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** Textos de cada serviço. O fluxo (pedido → pagamento → entrega → revisões) é o mesmo. */
const COPY: Record<ProKind, {
  title: string;
  eyebrow: string;
  lead: string;
  icon: typeof Mic2;
  unit: string;
  steps: [typeof Link2, string, string][];
  filesLabel: string;
  filesHint: (max: number) => string;
  accept: string;
  notesLabel: string;
  notesPlaceholder: string;
  login: string;
}> = {
  mixagem: {
    title: "Mixagem profissional",
    eyebrow: "Serviço profissional",
    lead: "Um engenheiro de áudio mixa a sua música à mão, faixa por faixa, e entrega pronta para as plataformas.",
    icon: Headphones,
    unit: "por música",
    steps: [
      [Link2, "Envie as faixas", "Faixas separadas (voz, violão, bateria…) pelo app, ou um link do Google Drive, WeTransfer ou Dropbox."],
      [CalendarClock, "Pague com segurança", "PIX, cartão ou boleto pelo Mercado Pago. O prazo começa na aprovação."],
      [Headphones, "Receba a mixagem", "O arquivo final chega no pedido, onde você conversa com o engenheiro."],
      [RotateCcw, "Peça ajustes", "Não ficou do seu jeito? Peça revisões dentro do limite do serviço."],
    ],
    filesLabel: "Faixas",
    filesHint: (max) => `Até ${max} faixas em WAV ou AIFF (ou um ZIP), todas começando no mesmo ponto.`,
    accept: ".wav,.aif,.aiff,.flac,.mp3,.m4a,.ogg,.zip,.mid,.midi",
    notesLabel: "Como você imagina o som? (opcional)",
    notesPlaceholder: "Referências de músicas, o que destacar, efeitos na voz…",
    login: "Crie sua conta para fazer o pedido de mixagem.",
  },
  producao: {
    title: "Produção musical",
    eyebrow: "Com um produtor de verdade",
    lead: "Envie a sua guia — voz e violão, piano ou só a voz — e um produtor transforma em música completa: arranjo, instrumentos, mixagem e master.",
    icon: Sparkles,
    unit: "por música",
    steps: [
      [Mic2, "Envie a sua guia", "Grave voz e violão (ou só a voz) no celular mesmo. Mande também a letra e músicas de referência."],
      [CalendarClock, "Pague com segurança", "PIX, cartão ou boleto pelo Mercado Pago. O prazo começa na aprovação."],
      [MessageCircle, "Acompanhe a produção", "O produtor conversa com você pelo pedido para acertar estilo, tom e andamento."],
      [RotateCcw, "Receba e ajuste", "A música chega pronta para lançar. Peça revisões dentro do limite do serviço."],
    ],
    filesLabel: "Guia da música",
    filesHint: () => "A gravação da guia (MP3, M4A, WAV ou vídeo). Pode mandar mais de um arquivo: ideias, trechos, partitura em PDF.",
    accept: ".wav,.aif,.aiff,.flac,.mp3,.m4a,.ogg,.aac,.mp4,.mov,.zip,.pdf,.txt,.mid,.midi",
    notesLabel: "Referências e como você imagina a música",
    notesPlaceholder: "Ex.: worship no estilo de… (cole links do YouTube ou Spotify), instrumentos que não podem faltar, clima, para onde vai a música…",
    login: "Crie sua conta para fazer o pedido de produção.",
  },
};

/** Lista os serviços do tipo pedido. Sem a coluna "kind" (migração ainda não aplicada), a mixagem lista todos. */
async function loadServices(kind: ProKind): Promise<Service[]> {
  const sb = supabaseBrowser();
  const cols = "id, name, description, price_brl, delivery_days, max_revisions, max_stems";
  const { data, error } = await sb.from("pro_services").select(cols).eq("active", true).eq("kind", kind).order("position");
  if (!error) return (data as Service[]) ?? [];
  if (kind === "producao") return [];
  const all = await sb.from("pro_services").select(cols).eq("active", true).order("position");
  return (all.data as Service[]) ?? [];
}

/** Campos de texto do pedido guardados no aparelho até o envio (os arquivos precisam ser escolhidos de novo). */
const DRAFT_FIELDS = ["project_name", "genre", "bpm", "files_url", "lyrics", "notes"] as const;
const draftKey = (kind: ProKind) => `mixpro.pedido.${kind}`;

export function ProView({ kind = "mixagem" }: { kind?: ProKind }) {
  const copy = COPY[kind];
  const { user, requireLogin } = useAccountCtx();
  const toast = useToast();
  const router = useRouter();
  const [services, setServices] = useState<Service[] | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [serviceId, setServiceId] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [mode, setMode] = useState<"upload" | "link">("upload");
  const [stemFiles, setStemFiles] = useState<File[]>([]);
  const [uploadPct, setUploadPct] = useState<number | null>(null);
  const [draftRestored, setDraftRestored] = useState(false);
  const formRef = useRef<HTMLFormElement | null>(null);
  /** Preenche o formulário com o rascunho salvo assim que ele aparece na tela. */
  const attachForm = useCallback(
    (el: HTMLFormElement | null) => {
      formRef.current = el;
      if (!el || el.dataset.draft) return;
      el.dataset.draft = "1";
      try {
        const d = JSON.parse(localStorage.getItem(draftKey(kind)) ?? "null") as Record<string, string> | null;
        if (!d) return;
        let any = false;
        for (const f of DRAFT_FIELDS) {
          const input = el.elements.namedItem(f) as HTMLInputElement | HTMLTextAreaElement | null;
          if (input && d[f]) {
            input.value = d[f];
            any = true;
          }
        }
        if (any) setDraftRestored(true);
      } catch {}
    },
    [kind],
  );
  function saveDraft() {
    const el = formRef.current;
    if (!el) return;
    const d: Record<string, string> = {};
    for (const f of DRAFT_FIELDS) {
      const v = (el.elements.namedItem(f) as HTMLInputElement | null)?.value?.trim();
      if (v) d[f] = v;
    }
    try {
      if (Object.keys(d).length) localStorage.setItem(draftKey(kind), JSON.stringify({ ...d, at: Date.now() }));
      else localStorage.removeItem(draftKey(kind));
    } catch {}
  }
  function clearDraft() {
    try {
      localStorage.removeItem(draftKey(kind));
    } catch {}
  }

  useEffect(() => {
    let alive = true;
    void loadServices(kind).then((list) => {
      if (!alive) return;
      setServices(list);
      if (list[0]) setServiceId(list[0].id);
    });
    return () => {
      alive = false;
    };
  }, [kind]);

  useEffect(() => {
    if (!user || !services) return;
    const ids = new Set(services.map((s) => s.id));
    supabaseBrowser()
      .from("pro_orders")
      .select("id, project_name, status, created_at, service_id")
      .order("created_at", { ascending: false })
      .then(({ data }) => setOrders(((data as Order[]) ?? []).filter((o) => ids.has(o.service_id))));
  }, [user, services]);

  const service = services?.find((s) => s.id === serviceId) ?? null;

  /** Envia os arquivos direto ao armazenamento (com progresso) e devolve o link da página dos arquivos. */
  async function uploadFiles(list: File[]): Promise<string> {
    const res = await fetch("/api/pro/uploads", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ files: list.map((f) => ({ name: f.name, bytes: f.size })) }),
    });
    const body = (await res.json().catch(() => null)) as { uploads?: string[]; files_url?: string; error?: string } | null;
    if (res.status === 503) {
      // envio pelo app fora do ar: a pessoa segue pelo link, sem perder o que já preencheu
      setMode("link");
      throw new Error("O envio pelo app está indisponível agora. Cole um link do Google Drive ou WeTransfer com os arquivos.");
    }
    if (!res.ok || !body?.uploads || !body.files_url) throw new Error(body?.error ?? "Não foi possível preparar o envio.");
    const total = list.reduce((a, f) => a + f.size, 0) || 1;
    let sent = 0;
    setUploadPct(0);
    try {
      for (let i = 0; i < list.length; i++) {
        const before = sent;
        await put(body.uploads[i], list[i], (p) => setUploadPct(((before + p * list[i].size) / total) * 100), undefined, () => new XMLHttpRequest()).catch(() => {
          throw new Error(`O envio de “${list[i].name}” não foi concluído. Verifique a internet e tente de novo, ou cole um link.`);
        });
        sent += list[i].size;
      }
    } finally {
      setUploadPct(null);
    }
    return body.files_url;
  }

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!service) return;
    const form = new FormData(e.currentTarget);
    if (!(await requireLogin(copy.login))) return;
    let files = String(form.get("files_url") ?? "").trim();
    if (mode === "link" && !/^https:\/\//i.test(files)) return toast.error("Cole o link dos arquivos (começa com https://).");
    if (mode === "upload" && !stemFiles.length) return toast.error("Escolha os arquivos.");
    if (kind === "mixagem" && mode === "upload" && stemFiles.filter((f) => !/\.(zip|mid|midi|txt|pdf)$/i.test(f.name)).length > service.max_stems)
      return toast.error(`Este serviço aceita até ${service.max_stems} faixas. Junte as extras ou escolha outro serviço.`);
    setSending(true);
    try {
      if (mode === "upload") files = await uploadFiles(stemFiles);
      const bpm = Number(form.get("bpm"));
      const lyrics = String(form.get("lyrics") ?? "").trim();
      const notes = [String(form.get("notes") ?? "").trim(), lyrics && `LETRA:\n${lyrics}`].filter(Boolean).join("\n\n");
      const res = await fetch("/api/pro/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          service_id: service.id,
          project_name: String(form.get("project_name")).trim(),
          genre: String(form.get("genre") ?? "").trim() || undefined,
          bpm: bpm >= 40 && bpm <= 300 ? Math.round(bpm) : undefined,
          notes: notes.slice(0, 8000) || undefined,
          files_url: files,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error ?? "Não foi possível criar o pedido.");
      // o pedido existe na conta (em Meus projetos): o rascunho não é mais necessário
      clearDraft();
      if (body.init_point) window.location.assign(body.init_point);
      else router.push(`/mixagem-profissional/pedidos/${body.order_id}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não foi possível criar o pedido.");
      setSending(false);
    }
  }

  const Icon = copy.icon;

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <PageHeader eyebrow={copy.eyebrow} title={copy.title} lead={copy.lead} />

      {services === null ? (
        <Card className="h-40 animate-pulse" aria-busy />
      ) : !service ? (
        <Card className="flex flex-col items-start gap-3 p-6">
          <p className="font-display text-lg font-semibold">Agenda fechada no momento</p>
          <p className="text-sm text-muted">Novos pedidos abrem em breve. Fale com a gente pelo WhatsApp para entrar na lista.</p>
          <a href={supportUrl(`Olá! Quero fazer um pedido de ${copy.title.toLowerCase()} no Mix Pro.`)} target="_blank" rel="noopener noreferrer">
            <Button variant="secondary">Falar no WhatsApp</Button>
          </a>
        </Card>
      ) : (
        <Card className="relative overflow-hidden p-6">
          <div aria-hidden className="pointer-events-none absolute -right-16 -top-16 size-52 rounded-full bg-primary/20 blur-3xl" />
          <div className="relative flex items-start gap-4">
            <span className="bg-brand grid size-12 shrink-0 place-items-center rounded-2xl text-white">
              <Icon className="size-6" aria-hidden />
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="font-display text-xl font-semibold">{service.name}</h2>
              {service.description && <p className="mt-1 text-sm text-muted">{service.description}</p>}
            </div>
          </div>
          <dl className="relative mt-5 grid grid-cols-3 gap-2 text-center sm:gap-3">
            {[
              [brl(service.price_brl), copy.unit],
              [`${service.delivery_days} dias`, "para entrega"],
              [String(service.max_revisions), "revisões inclusas"],
            ].map(([v, l]) => (
              <div key={l} className="rounded-2xl border border-border bg-surface-2/60 p-3">
                <dd className="font-display text-lg font-bold sm:text-xl">{v}</dd>
                <dt className="text-[11px] text-muted">{l}</dt>
              </div>
            ))}
          </dl>
        </Card>
      )}

      <Card className="p-5">
        <h2 className="mb-3 font-display text-lg font-semibold">Como funciona</h2>
        <ol className="grid gap-3 text-sm sm:grid-cols-2">
          {copy.steps.map(([StepIcon, t, d], i) => (
            <li key={t} className="flex gap-3 rounded-2xl border border-border p-3">
              <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-primary/15 text-primary-soft">
                <StepIcon className="size-4" aria-hidden />
              </span>
              <span>
                <span className="block font-medium">
                  {i + 1}. {t}
                </span>
                <span className="text-muted">{d}</span>
              </span>
            </li>
          ))}
        </ol>
      </Card>

      {service && (
        <Card className="p-5">
          <h2 className="mb-4 font-display text-lg font-semibold">Fazer pedido</h2>
          <form ref={attachForm} onSubmit={submit} onInput={saveDraft} className="flex flex-col gap-4">
            {draftRestored && (
              <p className="rounded-xl border border-violet-400/30 bg-primary/10 px-3 py-2 text-xs text-muted">
                Recuperamos o que você tinha preenchido. Se enviou arquivos pelo app, escolha-os de novo.{" "}
                <button
                  type="button"
                  className="underline"
                  onClick={() => {
                    clearDraft();
                    formRef.current?.reset();
                    setDraftRestored(false);
                  }}
                >
                  Começar do zero
                </button>
              </p>
            )}
            {services && services.length > 1 && (
              <label className="flex flex-col gap-1.5 text-sm">
                Serviço
                <select value={serviceId ?? ""} onChange={(e) => setServiceId(e.target.value)} className={inputCls}>
                  {services.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} — {brl(s.price_brl)}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label className="flex flex-col gap-1.5 text-sm">
              Nome da música
              <input name="project_name" required maxLength={120} className={inputCls} placeholder="Ex.: Minha Canção" />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="flex flex-col gap-1.5 text-sm">
                Estilo {kind === "mixagem" && "(opcional)"}
                <input name="genre" maxLength={60} required={kind === "producao"} className={inputCls} placeholder="Worship, sertanejo, pop…" />
              </label>
              <label className="flex flex-col gap-1.5 text-sm">
                BPM (opcional)
                <input name="bpm" type="number" min={40} max={300} step={1} className={inputCls} placeholder="120" />
              </label>
            </div>
            <div className="flex flex-col gap-2 text-sm">
              <span>{copy.filesLabel}</span>
              <Segmented
                label="Como enviar os arquivos"
                value={mode}
                onChange={setMode}
                options={[
                  { value: "upload", label: "Enviar pelo app", icon: Upload },
                  { value: "link", label: "Colar um link", icon: Link2 },
                ]}
              />
              {mode === "upload" ? (
                <>
                  <input
                    type="file"
                    multiple
                    accept={copy.accept}
                    onChange={(e) => setStemFiles(Array.from(e.target.files ?? []))}
                    className="text-sm file:mr-3 file:rounded-xl file:border-0 file:bg-primary file:px-3 file:py-2 file:font-semibold file:text-white"
                  />
                  {stemFiles.length > 0 && (
                    <span className="text-xs text-muted">
                      {stemFiles.length} arquivo{stemFiles.length > 1 ? "s" : ""} · {Math.max(1, Math.round(stemFiles.reduce((a, f) => a + f.size, 0) / 1e6))} MB
                    </span>
                  )}
                  {uploadPct !== null && <ProgressBar value={uploadPct} label="Enviando os arquivos" />}
                  <span className="text-xs text-subtle">
                    {copy.filesHint(service.max_stems)} Os arquivos ficam guardados por 30 dias e só você e o profissional têm acesso.
                  </span>
                </>
              ) : (
                <>
                  <input name="files_url" type="url" className={inputCls} placeholder="https://drive.google.com/…" />
                  <span className="text-xs text-subtle">
                    {copy.filesHint(service.max_stems)} No Google Drive, deixe o compartilhamento como “qualquer pessoa com o link”.
                  </span>
                </>
              )}
            </div>
            {kind === "producao" && (
              <label className="flex flex-col gap-1.5 text-sm">
                Letra (opcional)
                <textarea name="lyrics" maxLength={5000} rows={6} className={textareaCls} placeholder="Cole a letra completa, com as partes (verso, refrão…)" />
              </label>
            )}
            <label className="flex flex-col gap-1.5 text-sm">
              {copy.notesLabel}
              <textarea name="notes" maxLength={2500} rows={4} required={kind === "producao"} className={textareaCls} placeholder={copy.notesPlaceholder} />
            </label>
            <Button type="submit" size="lg" loading={sending}>
              Pagar {brl(service.price_brl)} e enviar pedido
            </Button>
          </form>
        </Card>
      )}

      {orders.length > 0 && (
        <Card className="p-2">
          <h2 className="px-3 pb-1 pt-3 font-display text-lg font-semibold">Meus pedidos</h2>
          {orders.map((o) => (
            <Link key={o.id} href={`/mixagem-profissional/pedidos/${o.id}`} className="flex items-center gap-3 rounded-xl px-3 py-3 text-sm hover:bg-white/5">
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{o.project_name}</span>
                <span className="text-xs text-subtle">{formatDate(o.created_at)}</span>
              </span>
              <ProStatusBadge status={o.status} />
              <ChevronRight className="size-4 text-subtle" aria-hidden />
            </Link>
          ))}
        </Card>
      )}
    </div>
  );
}
