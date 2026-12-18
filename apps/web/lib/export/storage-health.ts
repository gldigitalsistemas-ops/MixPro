import { R2Client, r2ConfigFromEnv } from "./r2";

/**
 * O armazenamento (R2) responde? Um HEAD de um objeto que não existe precisa voltar 404. Qualquer outra
 * resposta (403 "NotEntitled" quando o R2 foi desligado na Cloudflare, chave revogada, fora do ar) quer
 * dizer que nenhum envio vai funcionar: o app nem tenta o servidor e processa no aparelho direto,
 * sem reservar crédito, sem enviar o arquivo e sem deixar a pessoa esperando um erro.
 *
 * O resultado fica guardado por 60 s (OK) ou 20 s (falha) nesta instância, para não pagar uma ida ao R2
 * a cada pedido.
 */
export type StorageHealth = { ok: boolean; status: number | null };

const OK_TTL_MS = 60_000;
const FAIL_TTL_MS = 20_000;
let cache: { at: number; value: StorageHealth } | null = null;

export async function storageHealth(probe: () => Promise<number> = defaultProbe, now = Date.now()): Promise<StorageHealth> {
  if (cache && now - cache.at < (cache.value.ok ? OK_TTL_MS : FAIL_TTL_MS)) return cache.value;
  let value: StorageHealth;
  try {
    const status = await probe();
    value = { ok: status === 404 || (status >= 200 && status < 300), status };
  } catch {
    value = { ok: false, status: null };
  }
  cache = { at: now, value };
  return value;
}

export const resetStorageHealth = () => {
  cache = null;
};

async function defaultProbe(): Promise<number> {
  const r2 = new R2Client(r2ConfigFromEnv());
  const r = r2.sign("HEAD", "health/__probe__");
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 4000);
  try {
    const res = await fetch(r.url, { method: "HEAD", headers: r.headers, signal: ctrl.signal, cache: "no-store" });
    return res.status;
  } finally {
    clearTimeout(t);
  }
}

/** Resposta padrão quando o armazenamento está fora: o aparelho assume (mesmo código das demais recusas). */
export function storageDownResponse() {
  return Response.json(
    { error: "O processamento no servidor está indisponível agora. Você pode processar neste aparelho.", code: "CAPACITY", device: true },
    { status: 503 },
  );
}
