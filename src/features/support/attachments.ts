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
