"use client";

/**
 * Edição do Estúdio salva no próprio aparelho, como um projeto (lib/projects/local-store): o arquivo original e as
 * escolhas (preset, legendas, filtro, capa, CTA, post…). Cada arquivo aberto é um projeto em Meus projetos; se o
 * navegador fechar a página (falta de memória, ligação, troca de app), a pessoa volta e continua de onde parou.
 * Nada vai para o servidor.
 */
import { createProject, deleteProject, getPart, getProject, listProjects, updateProject } from "@/lib/projects/local-store";

export type SavedSession = {
  id: string;
  file: File;
  savedAt: number;
  /** Estado do estúdio (só dados simples: nada de áudio decodificado). */
  state: Record<string, unknown> | null;
};

const CURRENT_KEY = "mixpro.estudio.atual";
let currentId: string | null = null;
/** Escolhas feitas antes de o projeto terminar de ser criado (o arquivo grava depois de aberto). */
let pendingState: Record<string, unknown> | null = null;

function readCurrent(): string | null {
  if (currentId) return currentId;
  try {
    currentId = sessionStorage.getItem(CURRENT_KEY);
  } catch {}
  return currentId;
}

function setCurrent(id: string | null) {
  currentId = id;
  try {
    if (id) sessionStorage.setItem(CURRENT_KEY, id);
    else sessionStorage.removeItem(CURRENT_KEY);
  } catch {}
}

export const fileKeyOf = (f: { name: string; size: number; lastModified: number }) => `${f.name}|${f.size}|${f.lastModified}`;

/** Projeto aberto agora: sai dele (o próximo arquivo será outro projeto). Nada é apagado. */
export function leaveSession(): void {
  setCurrent(null);
  pendingState = null;
}

/** Continua um projeto já salvo (as próximas mudanças vão para ele). */
export function resumeSessionProject(id: string): void {
  setCurrent(id);
  pendingState = null;
}

/** Projeto salvo para este mesmo arquivo (escolhido de novo na galeria), se ainda existir. */
export async function findSessionFor(file: File): Promise<SavedSession | null> {
  const key = fileKeyOf(file);
  const m = (await listProjects("estudio")).find((p) => p.fileKey === key);
  return m ? loadSession(m.id) : null;
}

/** Guarda o arquivo uma vez, depois de aberto: cria o projeto. Devolve o erro (sem espaço, modo privado) para registro. */
export async function saveSessionFile(file: File): Promise<Error | null> {
  const r = await createProject(
    { type: "estudio", title: file.name, media: file.type.startsWith("video") || /\.(mp4|mov|m4v|webm|3gp|mkv)$/i.test(file.name) ? "video" : "audio", fileKey: fileKeyOf(file) },
    { file, state: pendingState },
  );
  if ("error" in r) return r.error;
  setCurrent(r.id);
  pendingState = null;
  return null;
}

/** Estado da edição (registro pequeno, gravado a cada mudança). */
export async function saveSessionState(state: Record<string, unknown>): Promise<void> {
  const id = readCurrent();
  if (!id) {
    pendingState = state;
    return;
  }
  await updateProject(id, { state });
}

/** Um projeto do Estúdio (padrão: o aberto agora, ou o mais recente). */
export async function loadSession(id?: string): Promise<SavedSession | null> {
  try {
    const pid = id ?? readCurrent() ?? (await listProjects("estudio"))[0]?.id;
    if (!pid) return null;
    const meta = await getProject(pid);
    const file = meta && (await getPart<File>(pid, "file"));
    if (!meta || !file) return null;
    return { id: pid, file, savedAt: meta.updatedAt, state: await getPart<Record<string, unknown>>(pid, "state") };
  } catch {
    return null;
  }
}

/** Para oferecer "Continuar" no Estúdio: o projeto mais recente que não é o aberto agora. */
export async function latestSession(): Promise<SavedSession | null> {
  const m = (await listProjects("estudio"))[0];
  return m ? loadSession(m.id) : null;
}

/** Apaga um projeto do Estúdio (pedido da pessoa). */
export async function deleteSession(id: string): Promise<void> {
  if (readCurrent() === id) leaveSession();
  await deleteProject(id);
}
