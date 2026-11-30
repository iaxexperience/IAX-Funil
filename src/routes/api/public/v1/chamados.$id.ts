import { createFileRoute } from "@tanstack/react-router";

// GET /api/public/v1/chamados/{id ou número} → chamado do sistema autenticado com o histórico público
export const Route = createFileRoute("/api/public/v1/chamados/$id")({
  server: {
    handlers: {
      GET: async ({ request, params }) => {
        const api = await import("@/features/support/api.server");
        const auth = await api.authenticate(request);
        if ("response" in auth) return auth.response;
        await (await import("@/features/guardian/guardian.server")).sendGuardianEvent({ event_type: "api_read", actor_user_id: `sistema:${auth.client.system}`, metadata: { recurso: "consultar_chamado" } }, request);
        try {
          const ticket = await api.findTicket(auth.client, params.id);
          if (!ticket) return api.apiError(404, "not_found", "Chamado não encontrado para este sistema.");
          const [events, attachments] = await Promise.all([api.ticketEvents(ticket.id), api.ticketAttachmentsPublic(ticket.id)]);
          return api.json({ data: { ...api.publicTicket(ticket, events), attachments } }); // url assinada válida por 1 hora
        } catch (error) {
          console.error("[api/chamados] get", error);
          return api.apiError(500, "internal_error", "Não foi possível consultar o chamado.");
        }
      },
    },
  },
});
