import { Loader2 } from "lucide-react";
import { cn } from "@/lib/cn";

export function Spinner({ className, label = "Carregando" }: { className?: string; label?: string }) {
  return (
    <span role="status" className={cn("inline-flex items-center gap-2 text-muted", className)}>
      <Loader2 className="size-4 animate-spin" aria-hidden />
      <span className="sr-only">{label}</span>
    </span>
  );
}

export function ProgressBar({ value, className, label }: { value: number; className?: string; label?: string }) {
  const v = Math.max(0, Math.min(100, value));
  return (
    <div
      role="progressbar"
      aria-valuenow={Math.round(v)}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={label}
      className={cn("h-2 w-full overflow-hidden rounded-full bg-white/8", className)}
    >
      <div className="bg-brand h-full rounded-full transition-[width] duration-300" style={{ width: `${v}%` }} />
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col items-center justify-center gap-3 px-6 py-12 text-center", className)}>
      {icon && <div className="grid size-14 place-items-center rounded-2xl bg-primary/15 text-violet-300">{icon}</div>}
      <h3 className="font-display text-lg font-semibold">{title}</h3>
      {description && <p className="max-w-sm text-sm text-muted">{description}</p>}
      {action}
    </div>
  );
}

export function Chip({
  active,
  className,
  children,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { active?: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      className={cn(
        "h-8 shrink-0 rounded-full border px-3.5 text-xs font-medium transition",
        active
          ? "bg-brand border-transparent text-white"
          : "border-border-strong text-muted hover:border-white/30 hover:text-text",
        className,
      )}
      {...props}
    >
      {children}
    </button>
  );
}

export function Logo({ className, compact }: { className?: string; compact?: boolean }) {
  // três faders de mesa de som em posições diferentes: a marca do Mix Pro
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <svg viewBox="0 0 32 32" className="size-8" aria-hidden>
        <rect width="32" height="32" rx="8" fill="#16181d" />
        <g stroke="#3a3e46" strokeWidth="1.4" strokeLinecap="round">
          <line x1="9.5" y1="7" x2="9.5" y2="25" />
          <line x1="16" y1="7" x2="16" y2="25" />
          <line x1="22.5" y1="7" x2="22.5" y2="25" />
        </g>
        {/* cores sólidas: um degradê com id fixo some quando há dois logos na página e o primeiro está oculto */}
        <rect x="6.75" y="15.5" width="5.5" height="3.8" rx="1.4" fill="#ff8a3d" />
        <rect x="13.25" y="9" width="5.5" height="3.8" rx="1.4" fill="#ff6b2c" />
        <rect x="19.75" y="18.8" width="5.5" height="3.8" rx="1.4" fill="#ff3d5a" />
      </svg>
      {!compact && (
        <span className="font-display text-[19px] font-bold tracking-tight">
          Mix<span className="text-primary">Pro</span>
        </span>
      )}
    </span>
  );
}
