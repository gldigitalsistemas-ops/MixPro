"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AudioLines, Film, Layers, Play, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";
import { formatDateTime } from "@/lib/cn";
import { deleteProject, listProjects, PROJECTS_EVENT } from "@/lib/projects/local-store";
import { daysLeft, LOCAL_RETENTION_DAYS, resumeHref, type LocalProjectMeta } from "@/lib/projects/rules";

const TYPE: Record<LocalProjectMeta["type"], string> = { estudio: "Estúdio", vs: "VS" };

/** Projetos em andamento salvos neste aparelho (Estúdio e VS): continuar de onde parou ou excluir. */
export function LocalProjectsList() {
  const toast = useToast();
  const [items, setItems] = useState<LocalProjectMeta[] | null>(null);
  const [now, setNow] = useState(0);

  const load = useCallback(async () => {
    const list = await listProjects();
    setItems(list);
    setNow(Date.now());
  }, []);

  useEffect(() => {
    // leitura do IndexedDB; o estado muda quando ela responde
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
    const on = () => void load();
    window.addEventListener(PROJECTS_EVENT, on);
    return () => window.removeEventListener(PROJECTS_EVENT, on);
  }, [load]);

  async function remove(m: LocalProjectMeta) {
    if (!window.confirm(`Excluir o projeto “${m.title}” deste aparelho? Isso não pode ser desfeito.`)) return;
    await deleteProject(m.id);
    toast.success("Projeto excluído.");
  }

  if (!items?.length) return null;
  return (
    <section className="flex flex-col gap-2">
      <div>
        <h2 className="text-sm font-semibold text-muted">Em andamento neste aparelho</h2>
        <p className="text-xs text-subtle">
          Tudo que você começa no Estúdio e no VS fica salvo aqui por {LOCAL_RETENTION_DAYS} dias desde a última mudança. Os arquivos ficam só neste
          aparelho e navegador.
        </p>
      </div>
      <ul className="flex flex-col gap-2">
        {items.map((m) => {
          const Icon = m.type === "vs" ? Layers : m.media === "video" ? Film : AudioLines;
          const left = daysLeft(m, now);
          return (
            <li key={m.id}>
              <Card className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
                <div className="flex min-w-0 flex-1 items-start gap-3">
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-white/[0.06]">
                    <Icon className="size-5" aria-hidden />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">{m.title}</p>
                    <p className="text-xs text-muted">
                      {TYPE[m.type]}
                      {m.type === "estudio" ? ` · ${m.media === "video" ? "vídeo" : "áudio"}` : " · pistas separadas"} · salvo em {formatDateTime(new Date(m.updatedAt).toISOString())}
                    </p>
                    <p className={left <= 1 ? "text-xs font-medium text-amber-300" : "text-xs text-subtle"}>
                      {left <= 1 ? "Sai do aparelho em até 24 horas: continue ou baixe antes" : `Fica salvo por mais ${left} dias`}
                    </p>
                  </div>
                  <Badge tone="primary">Em andamento</Badge>
                </div>
                <div className="flex gap-2">
                  <Link href={resumeHref(m)} className="bg-brand inline-flex h-9 items-center gap-1.5 rounded-xl px-4 text-sm font-semibold text-white">
                    <Play className="size-4" aria-hidden /> Continuar
                  </Link>
                  <Button size="sm" variant="ghost" onClick={() => void remove(m)} aria-label={`Excluir ${m.title}`}>
                    <Trash2 className="size-4" aria-hidden />
                  </Button>
                </div>
              </Card>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
