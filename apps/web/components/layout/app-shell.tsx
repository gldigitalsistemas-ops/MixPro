"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  AudioLines,
  Coins,
  FolderClock,
  Gift,
  Headphones,
  HelpCircle,
  Menu,
  MonitorDown,
  Shield,
  SlidersHorizontal,
  Sparkles,
  UserRound,
  Wand2,
  X,
  type LucideIcon,
} from "lucide-react";
import { useInstallApp } from "@/components/pwa/pwa";
import { useAccountCtx } from "@/components/account/account-provider";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/ui/misc";
import { cn } from "@/lib/cn";
import { SUPPORT_WHATSAPP_PRETTY, supportUrl } from "@/lib/support";
import { PlanEndedBanner } from "@/components/plans/plan-ended-banner";
import { SupportFab } from "@/components/support/support-link";
import { useMyPlan } from "@/components/plans/use-my-plan";

type Item = { href: string; label: string; short?: string; hint: string; icon: LucideIcon };
type Group = { title: string; items: Item[] };

/**
 * Navegação por tipo de recurso:
 *  - Criar: o que a pessoa faz sozinha no app (tratar som e vídeo, VS, ferramentas);
 *  - Profissionais: serviços feitos por gente (produção e mixagem, pagos por pedido);
 *  - Biblioteca: o que já foi feito;
 *  - Conta: créditos, indicação e dados.
 */
export const NAV: Group[] = [
  {
    title: "Criar",
    items: [
      { href: "/estudio", label: "Estúdio", hint: "Voz, instrumento e vídeo com som de estúdio", icon: SlidersHorizontal },
      { href: "/vs", label: "Criar VS", short: "VS", hint: "Separe voz, bateria, baixo e instrumentos", icon: AudioLines },
      { href: "/ferramentas", label: "Ferramentas", short: "Ferram.", hint: "Tom, andamento, conversão e mais", icon: Wand2 },
    ],
  },
  {
    title: "Profissionais",
    items: [
      { href: "/producao", label: "Produção", hint: "Sua guia vira música completa", icon: Sparkles },
      { href: "/mixagem-profissional", label: "Mixagem", hint: "Mixagem feita por engenheiro", icon: Headphones },
    ],
  },
  {
    title: "Biblioteca",
    items: [{ href: "/projetos", label: "Meus projetos", short: "Projetos", hint: "Exportações e pedidos", icon: FolderClock }],
  },
  {
    title: "Conta",
    items: [
      { href: "/creditos", label: "Créditos", hint: "Saldo e compra", icon: Coins },
      { href: "/indicar", label: "Indicar amigos", short: "Indicar", hint: "Ganhe créditos", icon: Gift },
      { href: "/conta", label: "Minha conta", short: "Conta", hint: "Dados e plano", icon: UserRound },
    ],
  },
];

const ALL = NAV.flatMap((g) => g.items);
const byHref = (h: string) => ALL.find((i) => i.href === h)!;
/** Celular: os quatro recursos mais usados + menu com tudo. */
const TABS = ["/estudio", "/vs", "/ferramentas", "/projetos"].map(byHref);

const isActive = (path: string, href: string) =>
  path === href || path.startsWith(href + "/") || (href === "/mixagem-profissional" && path.startsWith("/mixagem-profissional"));

function NavLink({ item, path, onClick, dense }: { item: Item; path: string; onClick?: () => void; dense?: boolean }) {
  const on = isActive(path, item.href);
  return (
    <Link
      href={item.href}
      onClick={onClick}
      aria-current={on ? "page" : undefined}
      className={cn(
        "group flex items-center gap-3 rounded-xl px-3 transition",
        dense ? "h-10 text-sm" : "py-2.5",
        on ? "bg-surface-3 text-text ring-1 ring-border-strong" : "text-muted hover:bg-surface-2 hover:text-text",
      )}
    >
      <item.icon className={cn("size-[18px] shrink-0", on ? "text-primary" : "text-subtle group-hover:text-muted")} aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{item.label}</span>
        {!dense && <span className="block truncate text-xs text-subtle">{item.hint}</span>}
      </span>
    </Link>
  );
}

function CreditsPill({ balance, admin }: { balance: number | null | undefined; admin: boolean }) {
  return (
    <Link
      href="/creditos"
      className="flex h-9 items-center gap-2 rounded-xl border border-border-strong bg-surface-2/70 px-3 text-sm transition hover:bg-surface-3"
      aria-label="Créditos"
    >
      <Coins className="size-4 text-warning" aria-hidden />
      <strong className="tabular-nums">{admin ? "∞" : (balance ?? "…")}</strong>
      <span className="hidden text-muted sm:inline">créditos</span>
    </Link>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const { user, account, isAdmin, requireLogin } = useAccountCtx();
  const install = useInstallApp();
  const myPlan = useMyPlan(user?.id);
  const [menu, setMenu] = useState(false);

  // fecha o menu ao trocar de página; trava a rolagem do fundo enquanto ele está aberto
  useEffect(() => {
    const t = setTimeout(() => setMenu(false), 0);
    return () => clearTimeout(t);
  }, [path]);
  useEffect(() => {
    if (!menu) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMenu(false);
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [menu]);

  const initial = (user?.name ?? user?.email ?? "?").slice(0, 1).toUpperCase();

  return (
    <div className="min-h-dvh md:grid md:grid-cols-[256px_minmax(0,1fr)]">
      {/* barra lateral (computador) */}
      <aside className="safe-top sticky top-0 hidden h-dvh flex-col border-r border-border bg-bg-elev/80 md:flex" aria-label="Navegação principal">
        <div className="flex h-16 items-center px-5">
          <Link href="/" aria-label="Mix Pro — início">
            <Logo />
          </Link>
        </div>
        <nav className="flex-1 overflow-y-auto px-3 pb-4">
          {NAV.map((g) => (
            <div key={g.title} className="mt-4 first:mt-1">
              <p className="px-3 pb-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-subtle">{g.title}</p>
              <div className="flex flex-col gap-0.5">
                {g.items.map((i) => (
                  <NavLink key={i.href} item={i} path={path} dense />
                ))}
              </div>
            </div>
          ))}
          {isAdmin && (
            <div className="mt-4">
              <p className="px-3 pb-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-subtle">Gestão</p>
              <NavLink item={{ href: "/admin", label: "Admin", hint: "", icon: Shield }} path={path} dense />
            </div>
          )}
        </nav>
        <div className="flex flex-col gap-2 border-t border-border p-3">
          {install && (
            <button
              onClick={() => void install()}
              className="flex h-10 items-center gap-2 rounded-xl border border-primary/40 bg-primary/10 px-3 text-sm text-primary-soft transition hover:bg-primary/15"
            >
              <MonitorDown className="size-4" aria-hidden /> Instalar o app
            </button>
          )}
          <a
            href={supportUrl("Olá! Preciso de ajuda no Mix Pro.")}
            target="_blank"
            rel="noopener noreferrer"
            className="flex h-10 items-center gap-2 rounded-xl px-3 text-sm text-muted transition hover:bg-surface-2 hover:text-text"
          >
            <HelpCircle className="size-4" aria-hidden /> Ajuda no WhatsApp
          </a>
        </div>
      </aside>

      <div className="flex min-h-dvh min-w-0 flex-col pb-[calc(4.25rem+env(safe-area-inset-bottom))] md:pb-0">
        {/* barra superior */}
        <header className="safe-top safe-x sticky top-0 z-40 border-b border-border bg-bg/85 backdrop-blur-xl">
          <div className="mx-auto flex h-14 w-full max-w-6xl items-center gap-3 px-4 md:h-16 md:px-8">
            <Link href="/" aria-label="Mix Pro — início" className="md:hidden">
              <Logo />
            </Link>
            <div className="ml-auto flex items-center gap-2">
              {install && (
                <button
                  onClick={() => void install()}
                  className="flex h-9 items-center gap-1.5 rounded-xl border border-primary/40 bg-primary/10 px-3 text-xs text-primary-soft md:hidden"
                >
                  <MonitorDown className="size-4" aria-hidden /> Instalar
                </button>
              )}
              {user && <CreditsPill balance={account?.balance} admin={isAdmin} />}
              {user ? (
                <Link
                  href="/conta"
                  aria-label="Minha conta"
                  className="bg-brand hidden size-9 place-items-center rounded-xl text-sm font-semibold text-white md:grid"
                >
                  {initial}
                </Link>
              ) : (
                <Button size="sm" variant="secondary" onClick={() => void requireLogin()}>
                  Entrar
                </Button>
              )}
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 md:px-8 md:py-8">
          <PlanEndedBanner plan={myPlan} />
          {children}
        </main>

        <footer className="hidden border-t border-border px-8 py-5 text-xs text-subtle md:block">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-1">
            <span>© Mix Pro</span>
            <Link href="/termos" className="hover:text-text">
              Termos
            </Link>
            <Link href="/privacidade" className="hover:text-text">
              Privacidade
            </Link>
            <Link href="/ajuda" className="hover:text-text">
              Ajuda
            </Link>
            <a href={supportUrl("Olá! Preciso de ajuda no Mix Pro.")} target="_blank" rel="noopener noreferrer" className="hover:text-text">
              WhatsApp {SUPPORT_WHATSAPP_PRETTY}
            </a>
          </div>
        </footer>
      </div>

      <SupportFab />

      {/* barra inferior (celular) */}
      <nav
        className="safe-x fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-border bg-bg/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl md:hidden"
        aria-label="Navegação"
      >
        {TABS.map((i) => {
          const on = isActive(path, i.href);
          return (
            <Link
              key={i.href}
              href={i.href}
              aria-current={on ? "page" : undefined}
              className={cn("relative flex h-[4.25rem] flex-col items-center justify-center gap-1 text-[11px] transition", on ? "text-text" : "text-muted")}
            >
              {on && <span aria-hidden className="bg-brand absolute top-0 h-0.5 w-8 rounded-full" />}
              <i.icon className={cn("size-5", on && "text-primary")} aria-hidden />
              {i.short ?? i.label}
            </Link>
          );
        })}
        <button
          type="button"
          onClick={() => setMenu(true)}
          aria-expanded={menu}
          aria-controls="menu-completo"
          className={cn("flex h-[4.25rem] flex-col items-center justify-center gap-1 text-[11px]", menu ? "text-text" : "text-muted")}
        >
          <Menu className="size-5" aria-hidden />
          Menu
        </button>
      </nav>

      {/* menu completo (celular) */}
      {menu && (
        <div className="fixed inset-0 z-[70] md:hidden" role="dialog" aria-modal="true" aria-label="Menu" id="menu-completo">
          <button type="button" aria-label="Fechar o menu" className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setMenu(false)} />
          <div className="safe-x absolute inset-x-0 bottom-0 max-h-[88dvh] overflow-y-auto rounded-t-3xl border-t border-border-strong bg-bg-elev pb-[calc(1rem+env(safe-area-inset-bottom))] pt-3">
            <div className="px-4">
            <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-white/15" aria-hidden />
            <div className="flex items-center justify-between py-2">
              <Logo />
              <button type="button" onClick={() => setMenu(false)} className="grid size-10 place-items-center rounded-xl text-muted hover:bg-surface-2" aria-label="Fechar">
                <X className="size-5" />
              </button>
            </div>
            {NAV.map((g) => (
              <div key={g.title} className="mt-3">
                <p className="px-1 pb-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-subtle">{g.title}</p>
                <div className="grid gap-1">
                  {g.items.map((i) => (
                    <NavLink key={i.href} item={i} path={path} onClick={() => setMenu(false)} />
                  ))}
                </div>
              </div>
            ))}
            {isAdmin && (
              <div className="mt-3">
                <NavLink item={{ href: "/admin", label: "Admin", hint: "Gestão do app", icon: Shield }} path={path} onClick={() => setMenu(false)} />
              </div>
            )}
            <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1 border-t border-border px-1 pt-3 text-xs text-subtle">
              <Link href="/ajuda">Ajuda</Link>
              <Link href="/termos">Termos</Link>
              <Link href="/privacidade">Privacidade</Link>
              <a href={supportUrl("Olá! Preciso de ajuda no Mix Pro.")} target="_blank" rel="noopener noreferrer">
                WhatsApp {SUPPORT_WHATSAPP_PRETTY}
              </a>
            </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
