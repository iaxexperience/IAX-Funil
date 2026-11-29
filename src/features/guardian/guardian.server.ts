/* Integração com o IAX Guardian (somente servidor). Importe dentro de handlers.
   - Eventos:  POST {GUARDIAN}/api/public/ingest-event   (x-api-key)
   - Decisão:  POST {GUARDIAN}/api/public/decision       (x-api-key)
   Regra de ouro: o Guardian NUNCA derruba o IAX Funil. Erro, timeout ou chave ausente = segue normalmente. */

export const guardianEventTypes = [
  'login_failed',
  'login_success',
  'session_active',
  'role_changed',
  'member_deactivated',
  'two_factor_disabled',
  'cash_closing_divergence',
  'order_cancelled',
  'discount_override',
  'after_hours_access',
  'ai_prompt',
  'record_viewed',
  'data_export',
  'report_exported',
  'api_read',
] as const;
export type GuardianEventType = (typeof guardianEventTypes)[number];

export type GuardianEvent = {
  event_type: GuardianEventType;
  actor_user_id?: string | null;
  actor_email?: string | null;
  metadata?: Record<string, unknown>;
  occurred_at?: string;
};

const TIMEOUT_MS = 1500;

function env(name: string) {
  return typeof process !== 'undefined' ? process.env?.[name] : undefined;
}

export function guardianConfig() {
  const key = env('IAX_GUARDIAN_KEY') ?? '';
  return {
    configured: key.length > 0,
    key,
    url: (env('GUARDIAN_URL') || 'https://iaxguardian.com.br').replace(/\/+$/, ''),
    companyId: env('GUARDIAN_COMPANY_ID') || 'iax-funil',
    /** "true" = bloqueia de verdade quando o Guardian negar; senão só monitora (registra "teria bloqueado"). */
    enforce: env('GUARDIAN_ENFORCE') === 'true',
  };
}

/** IP real do visitante (Cloudflare) a partir da requisição. */
export function clientIp(request: Request | undefined | null) {
  const h = request?.headers;
  return h?.get('cf-connecting-ip') || h?.get('x-real-ip') || h?.get('x-forwarded-for')?.split(',')[0]?.trim() || '';
}

async function post(path: string, body: unknown) {
  const cfg = guardianConfig();
  if (!cfg.configured) return { ok: false as const, status: 0, reason: 'not_configured' as const };
  try {
    const res = await fetch(`${cfg.url}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': cfg.key },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    return { ok: res.ok, status: res.status, data, reason: res.ok ? ('ok' as const) : ('http_error' as const) };
  } catch (error) {
    const timeout = error instanceof Error && /timeout|abort/i.test(error.name + error.message);
    return { ok: false as const, status: 0, reason: timeout ? ('timeout' as const) : ('network' as const) };
  }
}

/** Envia um evento de segurança. Nunca lança erro. */
export async function sendGuardianEvent(event: GuardianEvent, request?: Request | null) {
  const cfg = guardianConfig();
  if (!cfg.configured) return { ok: false, status: 0, reason: 'not_configured' as const };
  const ip = clientIp(request);
  const result = await post('/api/public/ingest-event', {
    event_type: event.event_type,
    source_company_id: cfg.companyId,
    actor_user_id: event.actor_user_id ?? undefined,
    actor_email: event.actor_email ?? undefined,
    metadata: { sistema: 'iax-funil', ...(ip ? { ip } : {}), ...(event.metadata ?? {}) },
    occurred_at: event.occurred_at ?? new Date().toISOString(),
  });
  if (!result.ok && result.reason !== 'not_configured') console.warn('[guardian] evento não enviado', event.event_type, result.reason, result.status);
  return result;
}

/** Consulta a API de decisão antes de uma ação (ex.: login). Falha aberta: em qualquer erro, permite. */
export async function guardianAllows(input: { ip: string; email: string; action: string }) {
  const cfg = guardianConfig();
  if (!cfg.configured) return { allow: true, wouldBlock: false, checked: false, enforce: cfg.enforce };
  const result = await post('/api/public/decision', input);
  if (!result.ok || !result.data) return { allow: true, wouldBlock: false, checked: false, enforce: cfg.enforce };
  const denied = result.data['allow'] === false;
  const wouldBlock = result.data['would_block'] === true || denied;
  if (wouldBlock) console.info('[guardian] decisão: bloquearia', input.action, input.email, input.ip, cfg.enforce ? '(bloqueando)' : '(só monitorando)');
  // Modo monitorar: registra mas deixa passar.
  return { allow: cfg.enforce ? !denied : true, wouldBlock, checked: true, enforce: cfg.enforce };
}
