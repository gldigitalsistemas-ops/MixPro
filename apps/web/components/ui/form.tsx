"use client";

import { cn } from "@/lib/cn";

/** Campos de formulário: o mesmo visual em todo o app. */
export const inputCls =
  "h-11 w-full rounded-xl border border-border-strong bg-surface-2/70 px-3 text-sm text-text placeholder:text-subtle outline-none transition focus:border-primary focus:bg-surface-2";
export const textareaCls =
  "w-full rounded-xl border border-border-strong bg-surface-2/70 p-3 text-sm text-text placeholder:text-subtle outline-none transition focus:border-primary focus:bg-surface-2";

/** Cabeçalho padrão das páginas: rótulo pequeno, título e uma linha explicando a página. */
export function PageHeader({
  eyebrow,
  title,
  lead,
  action,
  className,
}: {
  eyebrow?: string;
  title: React.ReactNode;
  lead?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <header className={cn("flex flex-wrap items-end justify-between gap-4", className)}>
      <div className="min-w-0 max-w-2xl">
        {eyebrow && <p className="mb-1.5 text-xs font-semibold uppercase tracking-[0.14em] text-primary-soft">{eyebrow}</p>}
        <h1 className="font-display text-3xl font-bold tracking-tight md:text-4xl">{title}</h1>
        {lead && <p className="mt-2 text-[15px] leading-relaxed text-muted">{lead}</p>}
      </div>
      {action}
    </header>
  );
}

/** Seletor de duas a quatro opções (no lugar de abas e rádios soltos). */
export function Segmented<T extends string>({
  value,
  onChange,
  options,
  label,
  className,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string; icon?: React.ComponentType<{ className?: string }> }[];
  label: string;
  className?: string;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cn("grid gap-1 rounded-2xl border border-border bg-surface-2/60 p-1", className)}
      style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
    >
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(o.value)}
            className={cn(
              "flex items-center justify-center gap-2 rounded-xl px-3 py-2 text-sm transition",
              on ? "bg-surface-3 font-semibold text-text shadow-sm ring-1 ring-border-strong" : "text-muted hover:text-text",
            )}
          >
            {o.icon && <o.icon className={cn("size-4", on && "text-primary-soft")} />}
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
