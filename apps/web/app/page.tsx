import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  AudioLines,
  Clapperboard,
  Coins,
  Drum,
  Gauge,
  Gift,
  Headphones,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Stethoscope,
  Wand2,
  Waves,
  type LucideIcon,
} from "lucide-react";
import { BusinessFooter } from "@/components/layout/business-footer";
import { ButtonLink } from "@/components/ui/button";
import { Logo } from "@/components/ui/misc";
import { DemoPlayer } from "@/components/landing/demo-player";
import { ShowcaseStrip } from "@/components/premium/showcase";
import { supabaseAdmin } from "@/lib/supabase/server";
import { SUPPORT_WHATSAPP_PRETTY, supportUrl } from "@/lib/support";

// página estática, refeita a cada hora (preços e dados da empresa vêm do admin)
export const revalidate = 3600;

export const metadata: Metadata = {
  title: "Mix Pro — Som de estúdio no celular, VS para tocar ao vivo e produção com profissionais",
  description:
    "Trate a voz, o instrumento e o vídeo com som de estúdio, crie o VS da sua música e peça produção ou mixagem a um profissional. Teste grátis no navegador.",
  keywords: [
    "mixagem online",
    "masterização online",
    "melhorar áudio do vídeo",
    "separar voz e instrumentos",
    "VS para tocar ao vivo",
    "produção musical online",
    "mixagem profissional",
    "som de estúdio no celular",
  ],
  openGraph: {
    title: "Mix Pro — Som de estúdio no celular",
    description: "Trate o som, crie o VS e produza a sua música com um profissional.",
    type: "website",
  },
};

type ServicePrice = { kind: string; price_brl: number };

/** Menor preço ativo de cada serviço profissional (Admin → Pedidos Pro). */
async function servicePrices(): Promise<Record<string, number>> {
  try {
    const { data, error } = await supabaseAdmin().from("pro_services").select("*").eq("active", true);
    if (error || !data) return {};
    const out: Record<string, number> = {};
    for (const s of data as ServicePrice[]) {
      const k = s.kind ?? "mixagem";
      out[k] = Math.min(out[k] ?? Infinity, Number(s.price_brl));
    }
    return out;
  } catch {
    return {};
  }
}

const brl = (v: number) => Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });

type Path = { href: string; icon: LucideIcon; title: string; text: string; send: string; get: string; price: React.ReactNode };

const CREATE = (): Path[] => [
  {
    href: "/estudio",
    icon: SlidersHorizontal,
    title: "Estúdio",
    text: "Voz, violão, bateria, podcast ou a música inteira: tira ruído, equaliza, comprime e masteriza no volume certo.",
    send: "Um áudio ou vídeo",
    get: "O mesmo arquivo com som de estúdio",
    price: (
      <span>
        <strong>Grátis</strong> para testar · R$ 1 por download
      </span>
    ),
  },
  {
    href: "/vs",
    icon: AudioLines,
    title: "Criar VS",
    text: "Voz, bateria, baixo e instrumentos em faixas separadas, com clique no andamento real — para tocar ao vivo.",
    send: "Uma música",
    get: "Faixas + clique, mixer e exportação",
    price: <span>Em créditos, por música</span>,
  },
  {
    href: "/ferramentas",
    icon: Wand2,
    title: "Ferramentas",
    text: "Mudar o tom e o andamento, juntar voz e playback, masterizar por referência e converter formatos.",
    send: "Um ou mais áudios",
    get: "O resultado pronto para baixar",
    price: (
      <span>
        A partir de <strong>2 créditos</strong>
      </span>
    ),
  },
];

const PRO = (prices: Record<string, number>): Path[] => [
  {
    href: "/producao",
    icon: Sparkles,
    title: "Produção musical",
    text: "Mande a sua guia — voz e violão ou só a voz — e um produtor transforma em música completa, pronta para lançar.",
    send: "A guia, a letra e referências",
    get: "Arranjo, mixagem e master, com revisões",
    price: prices.producao ? <span>A partir de <strong>{brl(prices.producao)}</strong></span> : <span className="text-muted">Agenda abrindo em breve</span>,
  },
  {
    href: "/mixagem-profissional",
    icon: Headphones,
    title: "Mixagem profissional",
    text: "Um engenheiro de áudio mixa a sua música à mão, faixa por faixa, conversando com você pelo pedido.",
    send: "As faixas separadas",
    get: "Mixagem e master com prazo e revisões",
    price: prices.mixagem ? <span>A partir de <strong>{brl(prices.mixagem)}</strong></span> : <span className="text-muted">Preço na página</span>,
  },
];

const FEATURES: { icon: LucideIcon; title: string; text: string }[] = [
  { icon: Wand2, title: "Som de estúdio em 1 toque", text: "Mais de 70 presets de engenheiro para voz, instrumentos, podcast e master." },
  { icon: Drum, title: "Bateria de estúdio", text: "Gravou no celular? O app acha bumbo, caixa e tons e dá o som do estilo." },
  { icon: Waves, title: "Adeus, ruído", text: "Ventilador, ar-condicionado, rua e chiado saem da fala com IA." },
  { icon: Stethoscope, title: "Diagnóstico", text: "Loudness, true peak, ruído, clipping, tom e BPM medidos antes de tratar." },
  { icon: Gauge, title: "Master por destino", text: "Volume certo para Reels, YouTube, Spotify ou ao vivo." },
  { icon: Clapperboard, title: "Vídeo com som novo", text: "Envie o vídeo e baixe o mesmo vídeo, imagem intacta, áudio tratado." },
];

const FAQ: [string, string][] = [
  ["Preciso instalar alguma coisa?", "Não. O Mix Pro funciona no navegador do celular ou do computador — e dá para colocá-lo na tela inicial como um app."],
  ["Eu pago antes de ouvir?", "Não. No Estúdio você ouve o antes e depois de graça, sem limite, e só usa crédito ao baixar."],
  ["Como funciona a Produção?", "Você envia a guia, a letra e músicas de referência e paga pelo Mercado Pago. Um produtor de verdade faz o arranjo, conversa com você pelo pedido e entrega a música mixada e masterizada, com revisões inclusas."],
  ["A música continua minha?", "Sim, sempre. Seus arquivos e a sua composição são seus."],
  ["Meus arquivos ficam guardados?", "No Estúdio, a imagem do vídeo nunca sai do aparelho. Nos pedidos profissionais, os arquivos ficam guardados por 30 dias e só você e o profissional têm acesso."],
  ["Quanto custa?", "Testar é grátis e cada download custa R$ 1 (ou menos nos planos). Produção e Mixagem têm preço fixo por música, mostrado antes do pedido."],
  ["Como falo com vocês?", `Pelo WhatsApp ${SUPPORT_WHATSAPP_PRETTY}: tire dúvidas antes de pagar ou peça ajuda com o envio. Respondemos pessoalmente.`],
];

function Console() {
  // ilustração: mesa com faders e medidor (sem dados reais)
  const channels: [string, number, number][] = [
    ["Voz", 0.72, 0.86],
    ["Violão", 0.55, 0.64],
    ["Bateria", 0.62, 0.78],
    ["Baixo", 0.48, 0.58],
    ["Master", 0.8, 0.92],
  ];
  return (
    <div className="relative mx-auto w-full max-w-md" aria-hidden>
      <div className="absolute -inset-8 -z-10 rounded-[3rem] bg-[radial-gradient(closest-side,rgba(255,107,44,.28),transparent)] blur-2xl" />
      <div className="glass bg-grid overflow-hidden rounded-3xl p-5 shadow-2xl">
        <div className="mb-4 flex items-center justify-between text-xs text-muted">
          <span className="flex items-center gap-2">
            <span className="size-2 rounded-full bg-success" /> Prévia ao vivo
          </span>
          <span className="font-mono">−14 LUFS · −1 dBTP</span>
        </div>
        <div className="grid grid-cols-5 gap-3">
          {channels.map(([name, fader, meter], i) => (
            <div key={name} className="flex flex-col items-center gap-2">
              <div className="relative flex h-44 w-full justify-center gap-1.5">
                <div className="relative h-full w-1.5 rounded-full bg-surface-3">
                  <div className="absolute inset-x-0 bottom-0 rounded-full bg-gradient-to-t from-success via-warning to-primary" style={{ height: `${meter * 100}%` }} />
                </div>
                <div className="relative h-full w-1 rounded-full bg-surface-3">
                  <div
                    className={i === 4 ? "bg-brand absolute left-1/2 h-4 w-7 -translate-x-1/2 rounded-md" : "absolute left-1/2 h-4 w-7 -translate-x-1/2 rounded-md bg-text/90"}
                    style={{ bottom: `calc(${fader * 100}% - 8px)` }}
                  />
                </div>
              </div>
              <span className={i === 4 ? "text-[11px] font-semibold text-primary-soft" : "text-[11px] text-muted"}>{name}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function PathCard({ p }: { p: Path }) {
  return (
    <Link href={p.href} className="glass group flex h-full flex-col gap-3 rounded-2xl p-5 transition hover:border-primary/40 hover:bg-surface-2">
      <div className="flex items-center gap-3">
        <span className="bg-brand grid size-11 shrink-0 place-items-center rounded-xl text-white">
          <p.icon className="size-5" />
        </span>
        <h3 className="font-display text-lg font-semibold leading-tight">{p.title}</h3>
      </div>
      <p className="text-sm text-muted">{p.text}</p>
      <div className="grid grid-cols-2 gap-2 text-xs">
        <span className="rounded-xl border border-border bg-surface-2/60 p-2.5">
          <span className="block text-subtle">Você envia</span>
          {p.send}
        </span>
        <span className="rounded-xl border border-border bg-surface-2/60 p-2.5">
          <span className="block text-subtle">Você recebe</span>
          {p.get}
        </span>
      </div>
      <div className="mt-auto flex items-center justify-between pt-1 text-sm">
        {p.price}
        <span className="flex items-center gap-1 font-medium text-primary-soft">
          Abrir <ArrowRight className="size-4 transition group-hover:translate-x-0.5" />
        </span>
      </div>
    </Link>
  );
}

export default async function Landing() {
  const prices = await servicePrices();
  return (
    <div className="safe-top safe-x flex min-h-dvh flex-col">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-4 py-5 md:px-8">
        <Logo />
        <nav className="flex items-center gap-1">
          <span className="hidden md:block">
            <ButtonLink href="#criar" variant="ghost" size="sm">
              Recursos
            </ButtonLink>
          </span>
          <span className="hidden sm:block">
            <ButtonLink href="#profissionais" variant="ghost" size="sm">
              Profissionais
            </ButtonLink>
          </span>
          <ButtonLink href="/estudio" size="sm">
            Abrir o app
          </ButtonLink>
        </nav>
      </header>

      <main className="flex-1 overflow-x-clip">
        <section className="mx-auto grid max-w-6xl items-center gap-12 px-4 pb-16 pt-6 md:grid-cols-[1.15fr_1fr] md:px-8 md:pt-14">
          <div className="flex flex-col gap-6">
            <span className="inline-flex items-center gap-2 self-start rounded-full border border-primary/30 bg-primary/10 px-3 py-1 text-xs text-primary-soft">
              <span className="size-1.5 rounded-full bg-primary" /> Teste grátis · sem instalar nada
            </span>
            <h1 className="font-display text-4xl font-bold leading-[1.04] tracking-tight md:text-6xl">
              Som de estúdio,
              <br />
              <span className="text-gradient">direto do celular.</span>
            </h1>
            <p className="max-w-xl text-lg text-muted">
              Trate a voz, o instrumento e o vídeo, crie o VS da sua música para tocar ao vivo e, quando quiser ir além, peça a produção ou a mixagem a um
              profissional.
            </p>
            <div className="flex flex-wrap gap-3">
              <ButtonLink href="/estudio" size="lg">
                Testar grátis agora
              </ButtonLink>
              <ButtonLink href="#profissionais" variant="secondary" size="lg">
                Produzir minha música
              </ButtonLink>
            </div>
            <p className="flex items-center gap-2 text-sm text-muted">
              <ShieldCheck className="size-4 text-success" /> Sua música continua sua. Pagamento seguro pelo Mercado Pago.
            </p>
          </div>
          <Console />
        </section>

        <section id="criar" className="mx-auto max-w-6xl scroll-mt-8 px-4 pb-14 md:px-8">
          <p className="mb-1 text-xs font-semibold uppercase tracking-[0.14em] text-primary-soft">Faça você mesmo</p>
          <h2 className="mb-2 font-display text-2xl font-semibold md:text-3xl">Criar</h2>
          <p className="mb-6 text-muted">Ferramentas para você usar na hora, no navegador. Ouve antes, paga só ao baixar.</p>
          <ul className="grid gap-4 md:grid-cols-3">
            {CREATE().map((p) => (
              <li key={p.href}>
                <PathCard p={p} />
              </li>
            ))}
          </ul>
        </section>

        <section id="profissionais" className="mx-auto max-w-6xl scroll-mt-8 px-4 pb-16 md:px-8">
          <p className="mb-1 text-xs font-semibold uppercase tracking-[0.14em] text-primary-soft">Feito por gente</p>
          <h2 className="mb-2 font-display text-2xl font-semibold md:text-3xl">Profissionais</h2>
          <p className="mb-6 text-muted">Um profissional trabalha na sua música, conversa com você pelo pedido e entrega com revisões inclusas.</p>
          <ul className="grid gap-4 md:grid-cols-2">
            {PRO(prices).map((p) => (
              <li key={p.href}>
                <PathCard p={p} />
              </li>
            ))}
          </ul>
        </section>

        <section className="mx-auto max-w-3xl px-4 pb-16 md:px-8">
          <h2 className="mb-4 text-center font-display text-2xl font-semibold md:text-3xl">Ouça a diferença</h2>
          <DemoPlayer />
        </section>

        <section className="mx-auto max-w-6xl px-4 pb-16 md:px-8">
          <ShowcaseStrip title="Vitrine: antes e depois de quem já usou" limit={6} />
        </section>

        <section className="mx-auto max-w-6xl px-4 pb-16 md:px-8">
          <h2 className="mb-2 font-display text-2xl font-semibold md:text-3xl">Um estúdio inteiro no bolso</h2>
          <p className="mb-8 text-muted">O que antes exigia programa caro, equipamento e muito tempo de edição.</p>
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map(({ icon: Icon, title, text }) => (
              <li key={title} className="glass flex gap-4 rounded-2xl p-5">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/15 text-primary-soft">
                  <Icon className="size-5" />
                </span>
                <span>
                  <h3 className="font-display font-semibold">{title}</h3>
                  <p className="mt-0.5 text-sm text-muted">{text}</p>
                </span>
              </li>
            ))}
          </ul>
        </section>

        <section className="mx-auto grid max-w-6xl gap-4 px-4 pb-16 sm:grid-cols-3 md:px-8">
          {[
            [Sparkles, "Grátis para testar", "Ouça o antes e depois sem limite e ganhe créditos ao criar a conta.", "text-primary-soft"],
            [Coins, "R$ 1 por download", "Compre só o que precisar, por PIX ou cartão — ou assine e pague menos.", "text-warning"],
            [Gift, "Ganhe créditos", "Indique amigos: vocês dois ganham na primeira compra.", "text-pink"],
          ].map(([Icon, t, d, c]) => {
            const I = Icon as LucideIcon;
            return (
              <div key={t as string} className="glass rounded-2xl p-6">
                <I className={`size-6 ${c as string}`} />
                <p className="mt-3 font-display text-2xl font-bold">{t as string}</p>
                <p className="text-sm text-muted">{d as string}</p>
              </div>
            );
          })}
        </section>

        <section className="mx-auto max-w-3xl px-4 pb-20 md:px-8">
          <h2 className="mb-6 font-display text-2xl font-semibold md:text-3xl">Perguntas frequentes</h2>
          <div className="flex flex-col gap-2">
            {FAQ.map(([q, a]) => (
              <details key={q} className="group rounded-2xl border border-border bg-surface/60 p-4">
                <summary className="cursor-pointer list-none font-medium">{q}</summary>
                <p className="mt-2 text-sm text-muted">{a}</p>
              </details>
            ))}
          </div>
          <div className="mt-10 flex flex-wrap justify-center gap-3">
            <ButtonLink href="/estudio" size="lg">
              Testar grátis agora
            </ButtonLink>
            <ButtonLink href={supportUrl("Olá! Vim pelo site do Mix Pro e tenho uma dúvida.")} variant="ghost" size="lg">
              Tirar dúvidas no WhatsApp
            </ButtonLink>
          </div>
        </section>
      </main>

      <BusinessFooter />
    </div>
  );
}
