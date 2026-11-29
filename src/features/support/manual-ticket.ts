import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { CreateTicket } from './validation';

/* A equipe IAX abre um chamado manualmente (ex.: cliente ligou ou mandou e-mail).
   Roda no servidor: o usuário precisa estar logado e o sistema precisa estar autorizado em api_clients. */

const ManualTicket = z.object({
  system: z.string().regex(/^[a-z0-9][a-z0-9-]{1,39}$/, 'Escolha o sistema.'),
  ticket: CreateTicket,
});
export type ManualTicketInput = z.input<typeof ManualTicket>;
export type ManualTicketResult = { ok: true; id: string; number: number } | { ok: false; error: string };

export const createManualTicket = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => ManualTicket.parse(data))
  .handler(async ({ data, context }): Promise<ManualTicketResult> => {
    const { supabase, userId } = context;
    const { data: profile } = await supabase.from('profiles').select('name').eq('id', userId).maybeSingle();
    const api = await import('./api.server');
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const { data: client } = await supabaseAdmin.from('api_clients').select('system').eq('system', data.system).maybeSingle();
    if (!client) return { ok: false, error: 'Sistema não cadastrado. Autorize o sistema em API de chamados → Sistemas e chaves.' };
    try {
      const { ticket } = await api.createTicketForSystem(data.system, { ...data.ticket, channel: 'manual' }, { aberto_por: profile?.name ?? 'Equipe IAX', aberto_por_id: userId });
      return { ok: true, id: ticket.id, number: ticket.number };
    } catch (error) {
      console.error('[chamados] manual', error);
      return { ok: false, error: 'Não foi possível abrir o chamado. Tente de novo.' };
    }
  });

export const listTicketSystems = createServerFn({ method: 'GET' })
  .middleware([requireSupabaseAuth])
  .handler(async (): Promise<{ system: string; name: string }[]> => {
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const { data } = await supabaseAdmin.from('api_clients').select('system,name').order('name');
    return (data ?? []) as { system: string; name: string }[];
  });
