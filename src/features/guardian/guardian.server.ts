/* Integração com o IAX Guardian (somente servidor). Importe dentro de handlers.
   - Eventos:  POST {URL}/api/public/ingest-event   (x-api-key)
   - Decisão:  POST {URL}/api/public/decision       (x-api-key)
   A configuração vem da tela IAX Guardian (tabela guardian_settings); se a tabela não existir,
   usa os segredos do Worker (IAX_GUARDIAN_KEY, GUARDIAN_URL, GUARDIAN_COMPANY_ID, GUARDIAN_ENFORCE).
   Regra de ouro: o Guardian NUNCA derruba o IAX Funil. Erro, timeout ou chave ausente = segue normalmente. */
import type { SupabaseClient } from '@supabase/supabase-js';

export const guardianEventTypes = [
  'login_failed', 'login_success', 'session_active', 'role_changed', 'member_deactivated', 'two_factor_disabled',
  'cash_closing_divergence', 'order_cancelled', 'discount_override', 'after_hours_access', 'ai_prompt',
  'record_viewed', 'data_export', 'report_exported', 'api_read',
] as const;
export type GuardianEventType = (typeof guardianEventTypes)[number];

export type GuardianEvent = {
  event_type: GuardianEventType;
  actor_user_id?: string | null;
  actor_email?: string | null;
  metadata?: Record<string, unknown>;
  occurred_at?: string;
};

export type GuardianSettings = {
  baseUrl: string;
  key: string;
  companyId: string;
  eventsEnabled: boolean;
  enforce: boolean;
  source: 'tela' | 'segredos' | 'nenhuma';
  updatedAt: string | null;
};

const TIMEOUT_MS = 1500;
const CACHE_MS = 30_000;
let cache: { at: number; value: GuardianSettings } | null = null;

const env = (name: string) => (typeof process !== 'undefined' ? process.env?.[name] : undefined);

async function db() {
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  return supabaseAdmin as unknown as SupabaseClient; // tabelas novas ainda fora dos tipos gerados
}

/** Aceita a URL base ou a URL completa de ingestão e devolve só a base. */
export function normalizeBaseUrl(url: string) {
  return url.trim().replace(/\/api\/public\/(ingest-event|decision)\/?$/i, '').replace(/\/+$/, '');
}

function fromEnv(): GuardianSettings {
  const key = env('IAX_GUARDIAN_KEY') ?? '';
  return {
    baseUrl: normalizeBaseUrl(env('GUARDIAN_URL') || 'https://iaxguardian.com.br'),
    key,
    companyId: env('GUARDIAN_COMPANY_ID') || 'iax-funil',
    eventsEnabled: true,
    enforce: env('GUARDIAN_ENFORCE') === 'true',
    source: key ? 'segredos' : 'nenhuma',
    updatedAt: null,
  };
}

export function clearGuardianCache() {
  cache = null;
}

export async function guardianSettings(force = false): Promise<GuardianSettings> {
  if (!force && cache && Date.now() - cache.at < CACHE_MS) return cache.value;
  let value = fromEnv();
  try {
    const { data, error } = await (await db()).from('guardian_settings').select('*').eq('id', 1).maybeSingle();
    if (!error && data && (data.api_key as string)) {
      value = {
        baseUrl: normalizeBaseUrl((data.base_url as string) || 'https://iaxguardian.com.br'),
        key: data.api_key as string,
        companyId: (data.company_id as string) || 'iax-funil',
        eventsEnabled: data.events_enabled !== false,
        enforce: data.enforce === true,
        source: 'tela',
        updatedAt: (data.updated_at as string) ?? null,
      };
    } else if (!error && data) {
      // Tela salva sem chave: usa URL/opções da tela e a chave dos segredos, se houver.
      value = { ...value, baseUrl: normalizeBaseUrl((data.base_url as string) || value.baseUrl), companyId: (data.company_id as string) || value.companyId, eventsEnabled: data.events_enabled !== false, enforce: data.enforce === true, updatedAt: (data.updated_at as string) ?? null };
    }
  } catch {
    /* sem tabela/banco: fica com os segredos */
  }
  cache = { at: Date.now(), value };
  return value;
}

export const guardianActive = (s: GuardianSettings) => Boolean(s.key) && s.eventsEnabled;

/** IP real do visitante (Cloudflare) a partir da requisição. */
export function clientIp(request: Request | undefined | null) {
  const h = request?.headers;
  return h?.get('cf-connecting-ip') || h?.get('x-real-ip') || h?.get('x-forwarded-for')?.split(',')[0]?.trim() || '';
}

type PostResult = { ok: boolean; status: number; reason: 'ok' | 'http_error' | 'timeout' | 'network' | 'not_configured' | 'disabled'; data?: Record<string, unknown> | null };

async function post(s: GuardianSettings, path: string, body: unknown): Promise<PostResult> {
  if (!s.key) return { ok: false, status: 0, reason: 'not_configured' };
  try {
    const res = await fetch(`${s.baseUrl}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': s.key },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    return { ok: res.ok, status: res.status, data, reason: res.ok ? 'ok' : 'http_error' };
  } catch (error) {
    const timeout = error instanceof Error && /timeout|abort/i.test(error.name + error.message);
    return { ok: false, status: 0, reason: timeout ? 'timeout' : 'network' };
  }
}

/** Envia um evento de segurança. Nunca lança erro. `settings` permite testar uma configuração ainda não salva. */
export async function sendGuardianEvent(event: GuardianEvent, request?: Request | null, settings?: GuardianSettings): Promise<PostResult> {
  const s = settings ?? (await guardianSettings());
  if (!s.key) return { ok: false, status: 0, reason: 'not_configured' };
  if (!s.eventsEnabled && !settings) return { ok: false, status: 0, reason: 'disabled' };
  const ip = clientIp(request);
  const result = await post(s, '/api/public/ingest-event', {
    event_type: event.event_type,
    source_company_id: s.companyId,
    actor_user_id: event.actor_user_id ?? undefined,
    actor_email: event.actor_email ?? undefined,
    metadata: { sistema: 'iax-funil', ...(ip ? { ip } : {}), ...(event.metadata ?? {}) },
    occurred_at: event.occurred_at ?? new Date().toISOString(),
  });
  if (!result.ok) console.warn('[guardian] evento não enviado', event.event_type, result.reason, result.status);
  return result;
}

async function recordFlag(email: string, ip: string, blocked: boolean, reason: string) {
  try {
    const client = await db();
    await client.from('guardian_login_flags').insert({ email, ip, blocked, reason: reason.slice(0, 300) });
    // Retenção de 90 dias.
    await client.from('guardian_login_flags').delete().lt('created_at', new Date(Date.now() - 90 * 86_400_000).toISOString());
  } catch {
    /* sem tabela: só não guarda o histórico */
  }
}

/** Consulta a API de decisão antes do login. Falha aberta: em qualquer erro, permite. */
export async function guardianAllows(input: { ip: string; email: string; action: string }, opts: { record?: boolean; settings?: GuardianSettings } = {}) {
  const s = opts.settings ?? (await guardianSettings());
  if (!s.key || (!s.eventsEnabled && !opts.settings)) return { allow: true, wouldBlock: false, checked: false, enforce: s.enforce, reason: '' };
  const result = await post(s, '/api/public/decision', input);
  if (!result.ok || !result.data) return { allow: true, wouldBlock: false, checked: false, enforce: s.enforce, reason: '' };
  const denied = result.data['allow'] === false;
  const wouldBlock = result.data['would_block'] === true || denied;
  const reason = typeof result.data['reason'] === 'string' ? (result.data['reason'] as string) : '';
  const allow = s.enforce ? !denied : true; // modo monitorar: registra, mas deixa passar
  if (wouldBlock && opts.record !== false) await recordFlag(input.email, input.ip, !allow, reason);
  return { allow, wouldBlock, checked: true, enforce: s.enforce, reason };
}

export async function loginFlags() {
  const client = await db();
  const since = new Date(Date.now() - 7 * 86_400_000).toISOString();
  const { data, error } = await client.from('guardian_login_flags').select('*').order('created_at', { ascending: false }).limit(100);
  if (error) throw new Error(error.code === 'PGRST205' || /does not exist|could not find/i.test(error.message) ? 'missing_table' : error.message);
  const rows = (data ?? []) as { id: string; created_at: string; email: string; ip: string; blocked: boolean; reason: string }[];
  const week = rows.filter((r) => r.created_at >= since);
  return { rows, wouldBlock7d: week.filter((r) => !r.blocked).length, blocked7d: week.filter((r) => r.blocked).length };
}

export async function saveGuardianSettings(input: { baseUrl: string; apiKey?: string | undefined; companyId: string; eventsEnabled: boolean; enforce: boolean }, userId: string) {
  const client = await db();
  const row: Record<string, unknown> = {
    id: 1,
    base_url: normalizeBaseUrl(input.baseUrl),
    company_id: input.companyId,
    events_enabled: input.eventsEnabled,
    enforce: input.enforce,
    updated_at: new Date().toISOString(),
    updated_by: userId,
  };
  if (input.apiKey !== undefined) row['api_key'] = input.apiKey;
  const { error } = await client.from('guardian_settings').upsert(row, { onConflict: 'id' });
  if (error) throw new Error(error.code === 'PGRST205' || /does not exist|could not find/i.test(error.message) ? 'missing_table' : error.message);
  clearGuardianCache();
}
