import { createServerFn } from '@tanstack/react-start';
import { getRequest } from '@tanstack/react-start/server';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';

/* Funções de servidor da integração com o IAX Guardian. A chave (IAX_GUARDIAN_KEY) nunca sai do servidor. */

const g = () => import('./guardian.server');

async function isOwner(userId: string) {
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  const { data } = await supabaseAdmin.from('user_roles').select('role').eq('user_id', userId).maybeSingle();
  return data?.role === 'admin';
}

const Email = z.string().trim().toLowerCase().email().max(160);

/** Antes do login: pergunta ao Guardian se pode entrar. Falha aberta. */
export const guardianLoginCheck = createServerFn({ method: 'POST' })
  .inputValidator((data: unknown) => z.object({ email: Email }).parse(data))
  .handler(async ({ data }) => {
    const { guardianAllows, clientIp } = await g();
    const decision = await guardianAllows({ ip: clientIp(getRequest()), email: data.email, action: 'login' });
    return { allow: decision.allow };
  });

/** Login recusado (senha errada etc.): registra o evento. */
export const guardianLoginFailed = createServerFn({ method: 'POST' })
  .inputValidator((data: unknown) => z.object({ email: Email, reason: z.string().max(60).default('') }).parse(data))
  .handler(async ({ data }) => {
    const { sendGuardianEvent } = await g();
    await sendGuardianEvent({ event_type: 'login_failed', actor_email: data.email, metadata: { motivo: data.reason } }, getRequest());
    return { ok: true };
  });

/** Eventos de usuário logado vindos do navegador (só os tipos permitidos). */
export const guardianTrack = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z
      .object({
        event_type: z.enum(['login_success', 'session_active', 'report_exported', 'data_export', 'record_viewed']),
        metadata: z.record(z.string().max(60), z.union([z.string().max(300), z.number(), z.boolean()])).default({}),
      })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    const { sendGuardianEvent } = await g();
    const email = (context.claims as { email?: string } | undefined)?.email ?? null;
    await sendGuardianEvent({ event_type: data.event_type, actor_user_id: context.userId, actor_email: email, metadata: data.metadata }, getRequest());
    return { ok: true };
  });

export type GuardianStatus = { ok: true; configured: boolean; url: string; companyId: string; enforce: boolean } | { ok: false; error: string };

export const guardianStatus = createServerFn({ method: 'GET' })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<GuardianStatus> => {
    if (!(await isOwner(context.userId))) return { ok: false, error: 'Somente o Proprietário vê a conexão com o Guardian.' };
    const { guardianConfig } = await g();
    const { configured, url, companyId, enforce } = guardianConfig();
    return { ok: true, configured, url, companyId, enforce };
  });

export type GuardianTestResult =
  | { ok: true; ingest: { ok: boolean; status: number; reason: string }; decision: { checked: boolean; allow: boolean; wouldBlock: boolean }; ms: number }
  | { ok: false; error: string };

/** Envia um evento de teste e consulta a API de decisão. */
export const guardianTest = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<GuardianTestResult> => {
    if (!(await isOwner(context.userId))) return { ok: false, error: 'Somente o Proprietário pode testar a conexão.' };
    const { guardianConfig, sendGuardianEvent, guardianAllows, clientIp } = await g();
    if (!guardianConfig().configured) return { ok: false, error: 'Chave do Guardian não configurada no servidor (segredo IAX_GUARDIAN_KEY no Cloudflare).' };
    const request = getRequest();
    const email = (context.claims as { email?: string } | undefined)?.email ?? '';
    const started = Date.now();
    const ingest = await sendGuardianEvent({ event_type: 'session_active', actor_user_id: context.userId, actor_email: email, metadata: { teste_conexao: true } }, request);
    const decision = await guardianAllows({ ip: clientIp(request), email, action: 'login' });
    return { ok: true, ingest: { ok: ingest.ok, status: ingest.status, reason: ingest.reason }, decision: { checked: decision.checked, allow: decision.allow, wouldBlock: decision.wouldBlock }, ms: Date.now() - started };
  });
