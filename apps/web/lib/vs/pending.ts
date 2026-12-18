"use client";

/**
 * Separações do VS que já estão na fila do servidor: elas terminam mesmo se a página fechar. Guardamos aqui o
 * job e o nome da música (o servidor não guarda o nome do arquivo) para oferecer "Abrir" quando a pessoa voltar.
 */
const KEY = "mixpro.vs.pendentes";
/** Depois disso as pistas já saíram do servidor (24 h; no Cofre do Plano Pro, 30 dias). */
const MAX_AGE_MS = 30 * 24 * 3600_000;

export type PendingVS = { jobId: string; name: string; at: number; /** Já virou projeto no aparelho, ou a pessoa dispensou. */ opened?: boolean };

function read(): PendingVS[] {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) ?? "[]") as PendingVS[];
    return Array.isArray(list) ? list.filter((p) => p && typeof p.jobId === "string" && Date.now() - p.at < MAX_AGE_MS) : [];
  } catch {
    return [];
  }
}

function write(list: PendingVS[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list.slice(0, 20)));
  } catch {}
}

export function rememberVSJob(jobId: string, name: string): void {
  write([{ jobId, name, at: Date.now() }, ...read().filter((p) => p.jobId !== jobId)]);
}

export function markVSJobOpened(jobId: string): void {
  write(read().map((p) => (p.jobId === jobId ? { ...p, opened: true } : p)));
}

/** Separações que ainda não foram abertas no VS (a mais recente primeiro). */
export function unopenedVSJobs(): PendingVS[] {
  return read().filter((p) => !p.opened);
}

export function vsJobName(jobId: string): string | null {
  return read().find((p) => p.jobId === jobId)?.name ?? null;
}
