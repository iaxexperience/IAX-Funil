import { createFileRoute } from "@tanstack/react-router";
import { SupportPage, type SupportSearch } from "@/features/support/page";
import { meta } from "@/features/sales/model";

const searchKeys = ["ticket", "system", "status", "priority", "q"] as const;

export const Route = createFileRoute("/chamados")({
  validateSearch: (search: Record<string, unknown>): SupportSearch => {
    const out: SupportSearch = {};
    for (const key of searchKeys) {
      const value = search[key];
      if (typeof value === "string" && value) out[key] = value.slice(0, 120);
    }
    return out;
  },
  head: () => meta("Chamados", "Central de chamados dos sistemas da IAX."),
  component: SupportPage,
});
