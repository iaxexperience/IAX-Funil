import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';

export type TicketAttachment = {
  id: string;
  ticket_id: string;
  event_id: string | null;
  name: string;
  content_type: string;
  size_bytes: number;
  uploaded_by: string;
  created_at: string;
  url: string;
  is_image: boolean;
};

/** Anexos de um chamado com links temporários (1 hora). Só para quem pode ver o chamado. */
export const ticketAttachments = createServerFn({ method: 'GET' })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ ticketId: z.string().uuid() }).parse(data))
  .handler(async ({ data, context }): Promise<TicketAttachment[]> => {
    // Confere a permissão com o cliente do próprio usuário (RLS de tickets).
    const { data: visible } = await context.supabase.from('tickets').select('id').eq('id', data.ticketId).maybeSingle();
    if (!visible) return [];
    const { signedAttachments } = await import('./attachments.server');
    return signedAttachments(data.ticketId);
  });

/** A equipe anexa arquivos a uma resposta que ela acabou de escrever (FormData: ticketId, eventId, file[]). */
export const teamAttach = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => {
    if (!(data instanceof FormData)) throw new Error('Envie FormData.');
    const ticketId = z.string().uuid().parse(data.get('ticketId'));
    const eventId = z.string().uuid().parse(data.get('eventId'));
    const files = data.getAll('file').filter((f): f is File => typeof f !== 'string');
    return { ticketId, eventId, files };
  })
  .handler(async ({ data, context }): Promise<{ ok: true; count: number } | { ok: false; error: string }> => {
    // A resposta precisa ser do próprio usuário e do chamado informado (lido com RLS).
    const { data: ev } = await context.supabase
      .from('ticket_events')
      .select('id,ticket_id,author_id')
      .eq('id', data.eventId)
      .maybeSingle();
    if (!ev || ev.ticket_id !== data.ticketId || ev.author_id !== context.userId) return { ok: false, error: 'Resposta não encontrada.' };
    const att = await import('./attachments.server');
    try {
      const files = await att.fromFormFiles(data.files);
      const rows = await att.storeAttachments(data.ticketId, data.eventId, files, 'equipe');
      return { ok: true, count: rows.length };
    } catch (error) {
      if (error instanceof att.AttachmentError) return { ok: false, error: error.message };
      console.error('[anexos] equipe', error);
      return { ok: false, error: 'Não foi possível enviar os anexos.' };
    }
  });
