import { createFileRoute } from "@tanstack/react-router";

// POST /api/public/v1/chamados/{id ou número}/mensagens → o sistema de origem responde no chamado
export const Route = createFileRoute("/api/public/v1/chamados/$id/mensagens")({
  server: {
    handlers: {
      POST: async ({ request, params }) => {
        const api = await import("@/features/support/api.server");
        const auth = await api.authenticate(request);
        if ("response" in auth) return auth.response;
        const body = await api.readJson(request, api.JSON_WITH_ATTACHMENTS_MAX);
        if ("response" in body) return body.response;
        const input = api.CreateMessage.safeParse(body.body);
        if (!input.success) {
          console.warn("[api/chamados] mensagem recusada (422)", auth.client.system, params.id, JSON.stringify(api.zodDetails(input.error)));
          return api.apiError(422, "invalid_body", "Mensagem inválida.", api.zodDetails(input.error));
        }
        try {
          const ticket = await api.findTicket(auth.client, params.id);
          if (!ticket) {
            console.warn("[api/chamados] mensagem 404: chamado não encontrado", auth.client.system, params.id);
            return api.apiError(404, "not_found", "Chamado não encontrado para este sistema.");
          }
          if (ticket.status === "fechado") {
            console.warn("[api/chamados] mensagem 409: chamado fechado", auth.client.system, `#${ticket.number}`);
            return api.apiError(409, "ticket_closed", "Este chamado está fechado. Abra um novo chamado.");
          }
          const { event, attachments } = await api.addSystemMessageWithAttachments(auth.client, ticket, input.data);
          console.log("[api/chamados] mensagem recebida", auth.client.system, `#${ticket.number}`, `status antes: ${ticket.status}`, attachments.length ? `${attachments.length} anexo(s)` : "");
          return api.json({ data: { id: event.id, kind: event.kind, body: event.body, created_at: event.created_at, attachments: attachments.map((a) => ({ id: a.id, name: a.name, content_type: a.content_type, size_bytes: a.size_bytes })) } }, 201);
        } catch (error) {
          const attErr = api.attachmentErrorResponse(error);
          if (attErr) return attErr;
          console.error("[api/chamados] message", error);
          return api.apiError(500, "internal_error", "Não foi possível registrar a mensagem.");
        }
      },
    },
  },
});
