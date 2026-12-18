/**
 * "O app foi atualizado enquanto a página estava aberta."
 *
 * Depois de um deploy, uma página antiga pode pedir arquivos (partes do app ou o script de um Worker)
 * que já não existem no servidor. O navegador então falha com mensagens técnicas como
 * "Failed to execute 'importScripts'" ou "ChunkLoadError". Aqui isso vira um erro com texto claro, e o
 * aviso "Nova versão" aparece na hora (as escolhas da pessoa ficam salvas no aparelho).
 */

export const STALE_ASSET_RE =
  /ChunkLoadError|Loading chunk|dynamically imported module|Importing a module script failed|importScripts|failed to load module|error loading dynamically/i;

export const isStaleAssetMessage = (msg: string) => STALE_ASSET_RE.test(msg);

/** Evento global que faz o aviso "Nova versão do Mix Pro" aparecer imediatamente. */
export const STALE_EVENT = "mixpro:stale";

export class AppUpdatedError extends Error {
  constructor() {
    super("O Mix Pro foi atualizado enquanto você usava. Toque em “Atualizar” no topo da tela e tente de novo: suas escolhas ficam salvas.");
    this.name = "AppUpdatedError";
  }
}

/** Avisa a interface de que há versão nova (sem recarregar sozinho, para não interromper uma tarefa). */
export function announceStale() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(STALE_EVENT));
}

/** Há uma versão publicada diferente da que está rodando nesta página? (sem internet: não se sabe → false) */
export async function newerVersionPublished(fetchFn: typeof fetch = fetch): Promise<boolean> {
  const current = process.env.NEXT_PUBLIC_BUILD_ID ?? "";
  if (!current) return false;
  try {
    const r = await fetchFn("/api/version", { cache: "no-store" });
    const { build } = (await r.json()) as { build?: string };
    return !!build && build !== current;
  } catch {
    return false;
  }
}

/**
 * Erro de um Worker. O script de um Worker que sumiu do servidor dispara `onerror` com "importScripts"
 * ou sem mensagem nenhuma; no segundo caso, confere se saiu versão nova antes de culpar a atualização.
 */
export async function workerError(e: ErrorEvent | Event, fallback: string, fetchFn: typeof fetch = fetch): Promise<Error> {
  const msg = (e as ErrorEvent).message ?? "";
  if (isStaleAssetMessage(msg) || (!msg && (await newerVersionPublished(fetchFn)))) {
    announceStale();
    return new AppUpdatedError();
  }
  return new Error(msg || fallback);
}
