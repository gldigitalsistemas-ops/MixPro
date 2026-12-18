"use client";

/**
 * VS separados, guardados no aparelho como projetos (lib/projects/local-store): a separação leva minutos, então se a
 * página fechar (ou o usuário sair e voltar) as pistas continuam em Meus projetos. Nada vai para o servidor.
 */
import { createProject, deleteProject, getPart, listProjects } from "@/lib/projects/local-store";
import type { Beats } from "./tempo";

export type SavedVS = {
  name: string;
  /** Identifica o arquivo (cobrança e "já separado"). */
  key: string;
  savedAt: number;
  sampleRate: number;
  beats: Beats;
  /** Separado no servidor (créditos já cobrados): baixar as pistas não cobra de novo. */
  paid?: boolean;
  /** Nomes das faixas (VS Premium: 7). Sem isso, as 4 do VS básico. */
  ids?: string[];
  /** [instrumento][canal] em 16 bits; o clique é gerado de novo a partir das batidas. */
  stems: Int16Array[][];
};

/** Salva o VS como projeto (o mesmo arquivo separado de novo substitui o anterior). */
export async function saveVS(v: SavedVS): Promise<{ id: string } | { error: Error }> {
  return createProject({ type: "vs", title: v.name, fileKey: v.key }, { vs: v });
}

/** Um VS salvo (padrão: o mais recente). */
export async function loadVS(id?: string): Promise<(SavedVS & { id: string }) | null> {
  const pid = id ?? (await listProjects("vs"))[0]?.id;
  if (!pid) return null;
  const v = await getPart<SavedVS>(pid, "vs");
  return v ? { ...v, id: pid } : null;
}

/** Só o nome e a data do mais recente (sem carregar as pistas na memória). */
export async function peekVS(): Promise<{ id: string; name: string; savedAt: number } | null> {
  const m = (await listProjects("vs"))[0];
  return m ? { id: m.id, name: m.title, savedAt: m.updatedAt } : null;
}

export async function clearVS(id: string): Promise<void> {
  await deleteProject(id);
}
