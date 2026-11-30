import { createFileRoute } from "@tanstack/react-router";

// POST /api/public/v1/chamados/{id, número ou ref:id-local}/avaliacao
//   { "resultado": "aprovado" }                          → Fechado (chat trancado)
//   { "resultado": "parcial",   "comentario": "..." }    → reabre + alerta o suporte
//   { "resultado": "rejeitado", "comentario": "..." }    → reabre + alerta o suporte
export const Route = createFileRoute("/api/public/v1/chamados/$id/avaliacao")({
  server: {
    handlers: {
      POST: async ({ request, params }) => {
        const api = await import("@/features/support/api.server");
        const auth = await api.authenticate(request);
        if ("response" in auth) return auth.response;
        const body = await api.readJson(request);
        if ("response" in body) return body.response;
        const input = api.Evaluation.safeParse(body.body);
        if (!input.success) {
          console.warn("[api/chamados] avaliação recusada (422)", auth.client.system, JSON.stringify(api.zodDetails(input.error)));
          return api.apiError(422, "invalid_body", "Envie { \"resultado\": \"aprovado\" | \"parcial\" | \"rejeitado\", \"comentario\": \"...\" }.", api.zodDetails(input.error));
        }
        try {
          const ticket = await api.findTicket(auth.client, params.id);
          if (!ticket) return api.apiError(404, "not_found", "Chamado não encontrado para este sistema.");
          const result = await api.evaluateTicket(auth.client, ticket, input.data);
          if ("error" in result) return api.apiError(409, result.error, result.message);
          console.log("[api/chamados] avaliação", auth.client.system, `#${ticket.number}`, input.data.resultado);
          return api.json({ data: api.publicTicket(result.ticket) });
        } catch (error) {
          console.error("[api/chamados] avaliação", error);
          return api.apiError(500, "internal_error", "Não foi possível registrar a avaliação.");
        }
      },
    },
  },
});
