import { createFileRoute } from "@tanstack/react-router";
import { ReportsPage, type ReportsSearch } from "@/features/reports/page";
import { meta } from "@/features/sales/model";

const keys = ["aba", "periodo", "responsavel"] as const;

export const Route = createFileRoute("/relatorios")({
  validateSearch: (search: Record<string, unknown>): ReportsSearch => {
    const out: ReportsSearch = {};
    for (const key of keys) {
      const value = search[key];
      if (typeof value === "string" && value) out[key] = value.slice(0, 80);
    }
    return out;
  },
  head: () => meta("Relatórios", "Relatórios de funil de vendas, agenda e chamados da IAX."),
  component: ReportsPage,
});
