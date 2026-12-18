import { withUser } from "@/lib/api";
import { premiumDeps } from "@/lib/export/server-deps";
import { createProject } from "@/lib/premium/server";
import { exportServerConfigured, failResponse, smallJson, unavailableResponse } from "@/lib/premium/route-helpers";

/** Cria um projeto premium e devolve uma URL de envio por arquivo (direto para o Cofre do projeto). */
export async function POST(req: Request) {
  const body = await smallJson<{ product?: string; title?: string; files?: { name: string; bytes: number; role?: string }[]; parent_id?: string }>(req);
  return withUser(async (userId) => {
    // Mix & Master IA, Produção por IA e VS Premium foram retirados: só continua a etapa final ("voz_final")
    // de um projeto de produção já pago. Pedidos novos de produção vão para o profissional (/producao).
    if (body?.product !== "voz_final")
      return Response.json({ error: "Este recurso foi retirado. Para produzir sua música, faça o pedido em Produção.", code: "INVALID_JOB" }, { status: 410 });
    if (!exportServerConfigured()) return unavailableResponse();
    const r = await createProject(premiumDeps(req), userId, { product: String(body?.product ?? ""), title: body?.title, files: Array.isArray(body?.files) ? body!.files : [], parentId: body?.parent_id ?? null });
    if (!r.ok) return failResponse(r);
    return Response.json({ project_id: r.projectId, uploads: r.uploads });
  });
}
