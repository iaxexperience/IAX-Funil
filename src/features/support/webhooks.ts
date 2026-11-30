import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';

/* Funções de servidor do webhook de chamados (chats interligados). */

const w = () => import('./webhooks.server');

async function canManage(userId: string) {
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  const { data } = await supabaseAdmin.from('user_roles').select('role').eq('user_id', userId).maybeSingle();
  const role = data?.role as string | undefined;
  return role === 'admin' || role === 'support';
}

const System = z.string().regex(/^[a-z0-9][a-z0-9-]{1,39}$/);
const MISSING = 'Rode docs/supabase/chamados-webhooks.sql no Supabase para ligar os chats.';

export type WebhookInfo =
  | {
      ok: true;
      configured: boolean;
      url: string;
      active: boolean;
      secretHint: string;
      lastStatus: number | null;
      lastError: string;
      lastSentAt: string | null;
      deliveries: { id: string; created_at: string; kind: string; ticket_number: number | null; events: number; status: number; ok: boolean; error: string; ms: number }[];
    }
  | { ok: false; error: string };

export const webhookInfo = createServerFn({ method: 'GET' })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ system: System }).parse(data))
  .handler(async ({ data, context }): Promise<WebhookInfo> => {
    if (!(await canManage(context.userId))) return { ok: false, error: 'Sem permissão.' };
    const { getWebhook, deliveries } = await w();
    try {
      const hook = await getWebhook(data.system);
      return {
        ok: true,
        configured: Boolean(hook?.url),
        url: hook?.url ?? '',
        active: hook?.active ?? true,
        secretHint: hook?.secret ? `…${hook.secret.slice(-4)}` : '',
        lastStatus: hook?.last_status ?? null,
        lastError: hook?.last_error ?? '',
        lastSentAt: hook?.last_sent_at ?? null,
        deliveries: hook ? await deliveries(data.system) : [],
      };
    } catch (error) {
      return { ok: false, error: error instanceof Error && error.message === 'missing_table' ? MISSING : 'Não foi possível carregar.' };
    }
  });

/** Salva URL/ativo. Na primeira vez (ou ao pedir), gera o segredo e devolve UMA vez. */
export const webhookSave = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z
      .object({
        system: System,
        url: z.string().trim().url('Informe a URL completa (https://…).').max(500).refine((u) => u.startsWith('https://'), 'Use uma URL https://'),
        active: z.boolean(),
        rotateSecret: z.boolean().default(false),
      })
      .parse(data),
  )
  .handler(async ({ data, context }): Promise<{ ok: true; secret: string | null } | { ok: false; error: string }> => {
    if (!(await canManage(context.userId))) return { ok: false, error: 'Sem permissão.' };
    const { getWebhook, newSecret, currentSequence, db } = await w();
    try {
      const current = await getWebhook(data.system);
      const secret = !current?.secret || data.rotateSecret ? newSecret() : null;
      const row: Record<string, unknown> = { system: data.system, url: data.url, active: data.active, updated_at: new Date().toISOString(), updated_by: context.userId };
      if (secret) row['secret'] = secret;
      // Ao ligar pela primeira vez, começa do "agora": não despeja o histórico antigo no outro sistema.
      if (!current) row['last_sequence'] = await currentSequence(data.system);
      const { error } = await (await db()).from('support_webhooks').upsert(row, { onConflict: 'system' });
      if (error) throw new Error(error.message);
      return { ok: true, secret };
    } catch (error) {
      const msg = error instanceof Error ? error.message : '';
      return { ok: false, error: msg === 'missing_table' ? MISSING : 'Não foi possível salvar.' };
    }
  });

export type WebhookTestResult = { ok: boolean; status: number; error: string; ms: number };

/** Envia um "ping" assinado para a URL salva. */
export const webhookTest = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ system: System }).parse(data))
  .handler(async ({ data, context }): Promise<WebhookTestResult> => {
    if (!(await canManage(context.userId))) return { ok: false, status: 0, error: 'Sem permissão.', ms: 0 };
    const { getWebhook, postSigned, logDelivery } = await w();
    let hook;
    try {
      hook = await getWebhook(data.system);
    } catch {
      return { ok: false, status: 0, error: MISSING, ms: 0 };
    }
    if (!hook?.url || !hook.secret) return { ok: false, status: 0, error: 'Salve a URL do webhook primeiro.', ms: 0 };
    const r = await postSigned(hook.url, hook.secret, 'ping', { type: 'ping', system: data.system, sent_at: new Date().toISOString() });
    await logDelivery({ system: data.system, kind: 'ping', status: r.status, ok: r.ok, error: r.error, ms: r.ms });
    return r;
  });

/** Reenvia o que estiver pendente (depois de corrigir a URL, por exemplo). */
export const webhookRetry = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ system: System }).parse(data))
  .handler(async ({ data, context }) => {
    if (!(await canManage(context.userId))) return { delivered: 0, pending: false, error: 'Sem permissão.' };
    const { deliverPending } = await w();
    let total = 0;
    for (let i = 0; i < 5; i++) {
      const r = await deliverPending(data.system);
      total += r.delivered;
      if (r.error || !r.pending) return { ...r, delivered: total };
    }
    return { delivered: total, pending: true, error: '' };
  });

/** Chamado pela tela Chamados depois de responder/mudar status: entrega na hora para o sistema de origem. */
export const webhookPush = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ ticketId: z.string().uuid() }).parse(data))
  .handler(async ({ data, context }) => {
    // Lê com o cliente do usuário (RLS): só dispara para chamados que ele pode ver.
    const { data: ticket } = await context.supabase.from('tickets').select('system').eq('id', data.ticketId).maybeSingle();
    if (!ticket?.system) return { delivered: 0, pending: false, error: '' };
    const { deliverPending } = await w();
    return deliverPending(ticket.system as string);
  });

/** Reenvia o status atual de todos os chamados do sistema (corrige divergências). */
export const webhookResync = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ system: System }).parse(data))
  .handler(async ({ data, context }) => {
    if (!(await canManage(context.userId))) return { sent: 0, failed: 0, error: 'Sem permissão.' };
    const { resyncStatuses } = await w();
    try {
      return await resyncStatuses(data.system);
    } catch (error) {
      return { sent: 0, failed: 0, error: error instanceof Error && error.message === 'missing_table' ? MISSING : 'Não foi possível sincronizar.' };
    }
  });
