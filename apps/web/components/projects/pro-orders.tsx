"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Headphones, Music2 } from "lucide-react";
import { Card } from "@/components/ui/card";
import { ProStatusBadge, PRO_STATUS } from "@/components/pro/pro-status";
import { formatDateTime } from "@/lib/cn";
import { supabaseBrowser } from "@/lib/supabase/client";

type Row = { id: string; project_name: string; status: string; created_at: string; pro_services: { name: string; kind?: string } | null };

/** Pedidos de Produção e Mixagem com profissional (ficam na conta: aparecem em qualquer aparelho). */
export function ProOrdersList() {
  const [rows, setRows] = useState<Row[] | null>(null);

  useEffect(() => {
    void supabaseBrowser()
      .from("pro_orders")
      .select("id, project_name, status, created_at, pro_services(*)")
      .order("created_at", { ascending: false })
      .limit(50)
      .then(({ data, error }) => setRows(error ? [] : ((data ?? []) as unknown as Row[])));
  }, []);

  if (!rows?.length) return null;
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-sm font-semibold text-muted">Produção e Mixagem com profissional</h2>
      <ul className="flex flex-col gap-2">
        {rows.map((r) => {
          const producao = r.pro_services?.kind === "producao";
          const Icon = producao ? Music2 : Headphones;
          return (
            <li key={r.id}>
              <Link href={`/mixagem-profissional/pedidos/${r.id}`} className="block">
                <Card className="flex items-start gap-3 p-4 transition hover:bg-white/[0.04]">
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-white/[0.06]">
                    <Icon className="size-5" aria-hidden />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">{r.project_name}</p>
                    <p className="text-xs text-muted">
                      {r.pro_services?.name ?? (producao ? "Produção musical" : "Mixagem profissional")} · {formatDateTime(r.created_at)}
                    </p>
                    <p className="text-xs text-subtle">{PRO_STATUS[r.status]?.hint}</p>
                  </div>
                  <ProStatusBadge status={r.status} />
                </Card>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
