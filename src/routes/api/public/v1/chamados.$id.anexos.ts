import { createFileRoute } from "@tanstack/react-router";

// POST /api/public/v1/chamados/{id, número ou ref:id-local}/anexos  (multipart/form-data)
//   campos: file (um ou mais arquivos, até 10 de 10 MB) · body (texto opcional) · author_name (opcional)
//   Cria uma mensagem do sistema de origem com os arquivos anexados.
// GET  /api/public/v1/chamados/{id}/anexos → lista os anexos com links assinados (válidos por 1 hora)
const MAX_MULTIPART = 105 * 1024 * 1024;

export const Route = createFileRoute("/api/public/v1/chamados/$id/anexos")({
  server: {
    handlers: {
      GET: async ({ request, params }) => {
        const api = await import("@/features/support/api.server");
        const auth = await api.authenticate(request);
        if ("response" in auth) return auth.response;
        try {
          const ticket = await api.findTicket(auth.client, params.id);
          if (!ticket) return api.apiError(404, "not_found", "Chamado não encontrado para este sistema.");
          return api.json({ data: await api.ticketAttachmentsPublic(ticket.id) });
        } catch (error) {
          console.error("[api/chamados] anexos get", error);
          return api.apiError(500, "internal_error", "Não foi possível listar os anexos.");
        }
      },
      POST: async ({ request, params }) => {
        const api = await import("@/features/support/api.server");
        const auth = await api.authenticate(request);
        if ("response" in auth) return auth.response;
        if (!(request.headers.get("content-type") ?? "").toLowerCase().includes("multipart/form-data")) {
          return api.apiError(415, "unsupported_media_type", "Envie multipart/form-data com o arquivo no campo \"file\". Para JSON use attachments em /mensagens.");
        }
        if (Number(request.headers.get("content-length") ?? 0) > MAX_MULTIPART) return api.apiError(413, "payload_too_large", "Envie no máximo 10 arquivos de 10 MB por vez.");
        let form: FormData;
        try {
          form = await request.formData();
        } catch {
          return api.apiError(400, "invalid_form", "Corpo multipart inválido.");
        }
        const files = [...form.getAll("file"), ...form.getAll("files"), ...form.getAll("anexo"), ...form.getAll("file[]")].filter((f): f is File => typeof f !== "string");
        const body = String(form.get("body") ?? form.get("mensagem") ?? "").trim().slice(0, 10_000);
        const author = String(form.get("author_name") ?? "").trim().slice(0, 120) || auth.client.name;
        try {
          const ticket = await api.findTicket(auth.client, params.id);
          if (!ticket) {
            console.warn("[api/chamados] anexo 404: chamado não encontrado", auth.client.system, params.id);
            return api.apiError(404, "not_found", "Chamado não encontrado para este sistema.");
          }
          if (ticket.status === "fechado") return api.apiError(409, "ticket_closed", "Este chamado está fechado. Abra um novo chamado.");
          const { event, attachments } = await api.addSystemUpload(auth.client, ticket, files, body, author);
          console.log("[api/chamados] anexos recebidos", auth.client.system, `#${ticket.number}`, `${attachments.length} arquivo(s)`);
          return api.json({ data: { id: event.id, kind: event.kind, body: event.body, created_at: event.created_at, attachments: attachments.map((a) => ({ id: a.id, name: a.name, content_type: a.content_type, size_bytes: a.size_bytes })) } }, 201);
        } catch (error) {
          const attErr = api.attachmentErrorResponse(error);
          if (attErr) return attErr;
          console.error("[api/chamados] anexos", error);
          return api.apiError(500, "internal_error", "Não foi possível gravar os anexos.");
        }
      },
    },
  },
});
