/**
 * Regras dos projetos salvos no aparelho (sem IndexedDB aqui, para testar):
 * prazo de guarda, limite de quantidade e quem sai primeiro quando falta espaço.
 */

/** Tempo que um projeto fica guardado no aparelho desde a última mudança (o mesmo de antes: 7 dias). */
export const LOCAL_RETENTION_DAYS = 7;
export const LOCAL_RETENTION_MS = LOCAL_RETENTION_DAYS * 24 * 3600_000;

/** Quantos projetos ficam no aparelho; o VS guarda as pistas (centenas de MB), então tem limite próprio. */
export const MAX_PROJECTS = 12;
export const MAX_VS_PROJECTS = 3;

export type LocalProjectType = "estudio" | "vs";

export type LocalProjectMeta = {
  id: string;
  type: LocalProjectType;
  /** Nome do arquivo (o que a pessoa reconhece). */
  title: string;
  /** Áudio ou vídeo (Estúdio). */
  media?: "audio" | "video";
  createdAt: number;
  updatedAt: number;
  /** Identifica o arquivo: abrir o mesmo arquivo de novo continua o mesmo projeto. */
  fileKey?: string;
};

export function expiresAt(m: Pick<LocalProjectMeta, "updatedAt">): number {
  return m.updatedAt + LOCAL_RETENTION_MS;
}

export function isExpired(m: Pick<LocalProjectMeta, "updatedAt">, now: number): boolean {
  return now >= expiresAt(m);
}

/** Dias que faltam, arredondando para cima (recém-salvo = 7; 1 = sai em até 24 horas; 0 = vencido). */
export function daysLeft(m: Pick<LocalProjectMeta, "updatedAt">, now: number): number {
  return Math.max(0, Math.ceil((expiresAt(m) - now) / (24 * 3600_000)));
}

/** Mais recente primeiro. */
export function byRecent(list: LocalProjectMeta[]): LocalProjectMeta[] {
  return [...list].sort((a, b) => b.updatedAt - a.updatedAt);
}

/**
 * Projetos que saem para caber um novo do tipo `adding`: os vencidos e, acima do limite, os mais antigos.
 * O projeto `keep` (o que está aberto) nunca sai.
 */
export function toEvict(list: LocalProjectMeta[], adding: LocalProjectType | null, now: number, keep?: string): string[] {
  const out = new Set(list.filter((m) => isExpired(m, now) && m.id !== keep).map((m) => m.id));
  /** Mantém no máximo `max` (os mais recentes, e sempre o `keep`); o resto sai. */
  const trim = (items: LocalProjectMeta[], max: number) => {
    let kept = 0;
    for (const m of byRecent(items)) {
      if (m.id === keep || kept < max) kept++;
      else out.add(m.id);
    }
  };
  // ao criar um projeto, deixa uma vaga para ele
  trim(list.filter((m) => m.type === "vs" && !out.has(m.id)), adding === "vs" ? MAX_VS_PROJECTS - 1 : MAX_VS_PROJECTS);
  trim(list.filter((m) => !out.has(m.id)), adding ? MAX_PROJECTS - 1 : MAX_PROJECTS);
  return [...out];
}

/** O mais antigo que pode sair quando o aparelho diz que não tem espaço (nunca o `keep`). */
export function oldestEvictable(list: LocalProjectMeta[], keep?: string): string | null {
  const c = byRecent(list).filter((m) => m.id !== keep);
  return c.length ? c[c.length - 1].id : null;
}

export function newProjectId(): string {
  const rnd = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID().replace(/-/g, "").slice(0, 16) : Math.random().toString(36).slice(2, 18);
  return `p_${rnd}`;
}

export const isLocalProjectId = (s: string | null | undefined): s is string => !!s && /^p_[a-z0-9]{6,32}$/i.test(s);

/** Endereço para continuar o projeto. */
export function resumeHref(m: Pick<LocalProjectMeta, "id" | "type">): string {
  return `${m.type === "vs" ? "/vs" : "/estudio"}?abrir=${m.id}`;
}
