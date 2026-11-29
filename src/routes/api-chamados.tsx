import { createFileRoute } from "@tanstack/react-router";
import { ApiDocsPage } from "@/features/support/api-page";
import { meta } from "@/features/sales/model";

export const Route = createFileRoute("/api-chamados")({
  head: () => meta("API de chamados", "Documentação da API para os sistemas da IAX abrirem chamados."),
  component: ApiDocsPage,
});
