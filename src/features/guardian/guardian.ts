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

const Overrides = z
  .object({
    baseUrl: z.string().trim().url('URL inválida.').max(300),
    apiKey: z.string().trim().max(500).optional(),
    companyId: z.string().trim().min(1).max(120).default('iax-funil'),
  })
  .partial();

export type GuardianStatus =
  | { ok: true; configured: boolean; keyHint: string; baseUrl: string; companyId: string; eventsEnabled: boolean; enforce: boolean; source: 'tela' | 'segredos' | 'nenhuma'; updatedAt: string | null }
  | { ok: false; error: string };

export const guardianStatus = createServerFn({ method: 'GET' })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<GuardianStatus> => {
    if (!(await isOwner(context.userId))) return { ok: false, error: 'Somente o Proprietário vê a conexão com o Guardian.' };
    const { guardianSettings } = await g();
    const s = await guardianSettings(true);
    return { ok: true, configured: Boolean(s.key), keyHint: s.key ? `…${s.key.slice(-4)}` : '', baseUrl: s.baseUrl, companyId: s.companyId, eventsEnabled: s.eventsEnabled, enforce: s.enforce, source: s.source, updatedAt: s.updatedAt };
  });

export const guardianSave = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z
      .object({
        baseUrl: z.string().trim().url('Informe a URL do Guardian.').max(300),
        apiKey: z.string().trim().max(500).optional(), // vazio/ausente = mantém a chave salva
        companyId: z.string().trim().min(1, 'Informe o id da empresa.').max(120),
        eventsEnabled: z.boolean(),
        enforce: z.boolean(),
      })
      .parse(data),
  )
  .handler(async ({ data, context }): Promise<{ ok: true } | { ok: false; error: string }> => {
    if (!(await isOwner(context.userId))) return { ok: false, error: 'Somente o Proprietário altera a conexão.' };
    const { saveGuardianSettings } = await g();
    try {
      await saveGuardianSettings({ ...data, apiKey: data.apiKey ? data.apiKey : undefined }, context.userId);
      return { ok: true };
    } catch (error) {
      const msg = error instanceof Error ? error.message : '';
      return { ok: false, error: msg === 'missing_table' ? 'Tabela de configuração não existe. Rode docs/supabase/guardian.sql no Supabase.' : 'Não foi possível salvar.' };
    }
  });

export type GuardianTestResult = { ok: true; status: number; reason: string; ms: number } | { ok: false; error: string };

/** Testar conexão: envia um evento de teste (com a configuração do formulário, se informada). */
export const guardianTest = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => Overrides.parse(data ?? {}))
  .handler(async ({ data, context }): Promise<GuardianTestResult> => {
    if (!(await isOwner(context.userId))) return { ok: false, error: 'Somente o Proprietário pode testar a conexão.' };
    const { guardianSettings, sendGuardianEvent, normalizeBaseUrl } = await g();
    const saved = await guardianSettings(true);
    const s = { ...saved, baseUrl: data.baseUrl ? normalizeBaseUrl(data.baseUrl) : saved.baseUrl, key: data.apiKey || saved.key, companyId: data.companyId || saved.companyId };
    if (!s.key) return { ok: false, error: 'Informe a chave de API (x-api-key).' };
    const email = (context.claims as { email?: string } | undefined)?.email ?? '';
    const started = Date.now();
    const r = await sendGuardianEvent({ event_type: 'session_active', actor_user_id: context.userId, actor_email: email, metadata: { teste_conexao: true } }, getRequest(), s);
    return { ok: true, status: r.status, reason: r.reason, ms: Date.now() - started };
  });

export type GuardianVerifyResult = { ok: true; checked: boolean; allow: boolean; wouldBlock: boolean; reason: string; ms: number } | { ok: false; error: string };

/** Verificar a API de decisão (simula o login do próprio usuário; não grava no histórico). */
export const guardianVerify = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<GuardianVerifyResult> => {
    if (!(await isOwner(context.userId))) return { ok: false, error: 'Somente o Proprietário pode verificar.' };
    const { guardianSettings, guardianAllows, clientIp } = await g();
    const s = await guardianSettings(true);
    if (!s.key) return { ok: false, error: 'Salve a chave do Guardian primeiro.' };
    const email = (context.claims as { email?: string } | undefined)?.email ?? '';
    const started = Date.now();
    const d = await guardianAllows({ ip: clientIp(getRequest()), email, action: 'login' }, { record: false, settings: s });
    return { ok: true, checked: d.checked, allow: d.allow, wouldBlock: d.wouldBlock, reason: d.reason, ms: Date.now() - started };
  });

export type GuardianFlags =
  | { ok: true; rows: { id: string; created_at: string; email: string; ip: string; blocked: boolean; reason: string }[]; wouldBlock7d: number; blocked7d: number }
  | { ok: false; error: string };

export const guardianFlags = createServerFn({ method: 'GET' })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<GuardianFlags> => {
    if (!(await isOwner(context.userId))) return { ok: false, error: 'Somente o Proprietário vê os logins sinalizados.' };
    const { loginFlags } = await g();
    try {
      return { ok: true, ...(await loginFlags()) };
    } catch (error) {
      return { ok: false, error: error instanceof Error && error.message === 'missing_table' ? 'Rode docs/supabase/guardian.sql no Supabase para guardar o histórico.' : 'Não foi possível carregar o histórico.' };
    }
  });
