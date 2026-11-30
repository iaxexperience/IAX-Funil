import { createFileRoute } from "@tanstack/react-router";

// API de chamados para os sistemas da IAX (FindFlow, Pulse Doações, Pulse PEP Clinic…).
// GET  /api/public/v1/chamados          → lista os chamados do sistema autenticado
// POST /api/public/v1/chamados          → abre um chamado (idempotente por external_ref)
export const Route = createFileRoute("/api/public/v1/chamados")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const api = await import("@/features/support/api.server");
        const auth = await api.authenticate(request);
        if ("response" in auth) return auth.response;
        await (await import("@/features/guardian/guardian.server")).sendGuardianEvent({ event_type: "api_read", actor_user_id: `sistema:${auth.client.system}`, metadata: { recurso: "listar_chamados" } }, request);
        const params = Object.fromEntries(new URL(request.url).searchParams);
        const query = api.ListQuery.safeParse(params);
        if (!query.success) return api.apiError(422, "invalid_query", "Parâmetros inválidos.", api.zodDetails(query.error));
        try {
          const tickets = await api.listTickets(auth.client, query.data);
          return api.json({ data: tickets.map((t) => api.publicTicket(t)) });
        } catch (error) {
          console.error("[api/chamados] list", error);
          return api.apiError(500, "internal_error", "Não foi possível listar os chamados.");
        }
      },
      POST: async ({ request }) => {
        const api = await import("@/features/support/api.server");
        const auth = await api.authenticate(request);
        if ("response" in auth) return auth.response;
        const body = await api.readJson(request, api.JSON_WITH_ATTACHMENTS_MAX);
        if ("response" in body) return body.response;
        const input = api.CreateTicket.safeParse(body.body);
        if (!input.success) {
          console.warn("[api/chamados] recusado (422)", auth.client.system, JSON.stringify(api.zodDetails(input.error)));
          return api.apiError(422, "invalid_body", "Dados do chamado inválidos.", api.zodDetails(input.error));
        }
        try {
          const { ticket, created, attachments } = await api.createTicketWithAttachments(auth.client, input.data);
          console.log("[api/chamados] recebido", auth.client.system, `#${ticket.number}`, created ? "novo" : "já existia", attachments.length ? `${attachments.length} anexo(s)` : "");
          return api.json({ data: { ...api.publicTicket(ticket), attachments: attachments.map((a) => ({ id: a.id, name: a.name, content_type: a.content_type, size_bytes: a.size_bytes })) } }, created ? 201 : 200);
        } catch (error) {
          const attErr = api.attachmentErrorResponse(error);
          if (attErr) return attErr;
          console.error("[api/chamados] create", error);
          return api.apiError(500, "internal_error", "Não foi possível abrir o chamado.");
        }
      },
    },
  },
});
