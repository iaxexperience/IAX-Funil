/* Webhook de chamados (somente servidor; importe dentro de handlers).
   Quando a equipe responde ou muda o status de um chamado, o IAX Funil faz POST na URL
   cadastrada do sistema de origem (ex.: FindFlow), assinado com HMAC-SHA256.

   Cabeçalhos enviados:
     X-IAX-Event:     chamado.atualizado | ping
     X-IAX-Timestamp: segundos Unix
     X-IAX-Signature: sha256=<hex( HMAC_SHA256(segredo, `${timestamp}.${corpo}`) )>

   Entrega em ordem e sem perder nada: guarda até qual evento foi entregue (last_sequence).
   Se a URL falhar, o cursor não avança e a próxima atualização (ou "Reenviar pendentes")
   tenta de novo. O feed GET /notificacoes continua disponível como reserva. */
import type { SupabaseClient } from '@supabase/supabase-js';

const TIMEOUT_MS = 15_000; // dá tempo do outro sistema copiar os anexos
const BATCH = 100;

export type WebhookRow = {
  system: string;
  url: string;
  secret: string;
  active: boolean;
  last_sequence: number;
  last_status: number | null;
  last_error: string;
  last_sent_at: string | null;
  updated_at: string;
};

export type WebhookEvent = {
  id: string;
  sequence: number;
  kind: 'mensagem' | 'status';
  body: string;
  author_name: string;
  from_status: string | null;
  to_status: string | null;
  created_at: string;
  /** Imagens e arquivos da resposta (links assinados válidos por 7 dias: copie para o seu armazenamento). */
  attachments: { id: string; event_id: string | null; name: string; content_type: string; size_bytes: number; url: string; created_at: string }[];
};

export type WebhookPayload = {
  type: 'chamado.atualizado';
  system: string;
  sent_at: string;
  ticket: { id: string; number: number; external_ref: string | null; title: string; status: string; priority: string };
  events: WebhookEvent[];
};

export async function db() {
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  return supabaseAdmin as unknown as SupabaseClient; // tabelas novas fora dos tipos gerados
}

export function missingTable(error: { code?: string; message: string } | null) {
  return Boolean(error && (error.code === 'PGRST205' || error.code === '42P01' || /does not exist|could not find/i.test(error.message)));
}

export function newSecret() {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return `whsec_${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')}`;
}

async function hmacHex(secret: string, text: string) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(text));
  return Array.from(new Uint8Array(sig), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Faz o POST assinado. Nunca lança erro. */
export async function postSigned(url: string, secret: string, event: string, payload: unknown) {
  const body = JSON.stringify(payload);
  const ts = Math.floor(Date.now() / 1000).toString();
  const started = Date.now();
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'user-agent': 'IAX-Funil-Webhook/1',
        'x-iax-event': event,
        'x-iax-timestamp': ts,
        'x-iax-signature': `sha256=${await hmacHex(secret, `${ts}.${body}`)}`,
      },
      body,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const text = res.ok ? '' : (await res.text().catch(() => '')).slice(0, 200);
    return { ok: res.ok, status: res.status, error: res.ok ? '' : `HTTP ${res.status}${text ? `: ${text}` : ''}`, ms: Date.now() - started };
  } catch (error) {
    const timeout = error instanceof Error && /timeout|abort/i.test(error.name + error.message);
    return { ok: false, status: 0, error: timeout ? 'Sem resposta em 15 s' : `Falha de rede${error instanceof Error ? `: ${error.message.slice(0, 120)}` : ''}`, ms: Date.now() - started };
  }
}

export async function getWebhook(system: string): Promise<WebhookRow | null> {
  const { data, error } = await (await db()).from('support_webhooks').select('*').eq('system', system).maybeSingle();
  if (error) throw new Error(missingTable(error) ? 'missing_table' : error.message);
  return (data as WebhookRow | null) ?? null;
}

async function logDelivery(row: { system: string; kind: string; ticket_number?: number | null; events?: number; status: number; ok: boolean; error: string; ms: number }) {
  try {
    const client = await db();
    await client.from('support_webhook_deliveries').insert({ ...row, error: row.error.slice(0, 300) });
    await client.from('support_webhook_deliveries').delete().lt('created_at', new Date(Date.now() - 30 * 86_400_000).toISOString());
  } catch {
    /* histórico é opcional */
  }
}

/** Maior sequence já existente para o sistema (para não reenviar o passado ao ligar o webhook). */
export async function currentSequence(system: string) {
  const { data } = await (await db())
    .from('ticket_events')
    .select('sequence,tickets!inner(system)')
    .eq('tickets.system', system)
    .order('sequence', { ascending: false })
    .limit(1);
  return (data?.[0] as { sequence?: number } | undefined)?.sequence ?? 0;
}

type Row = {
  id: string; sequence: number; kind: string; body: string; author_name: string; from_status: string | null; to_status: string | null; created_at: string;
  tickets: { id: string; number: number; external_ref: string | null; title: string; status: string; priority: string };
};

/** Entrega, em ordem, tudo o que a equipe fez desde o último envio. */
export async function deliverPending(system: string): Promise<{ delivered: number; pending: boolean; error: string; skipped?: string }> {
  let hook: WebhookRow | null;
  try {
    hook = await getWebhook(system);
  } catch {
    return { delivered: 0, pending: false, error: '', skipped: 'sem_tabela' };
  }
  if (!hook || !hook.active || !hook.url || !hook.secret) return { delivered: 0, pending: false, error: '', skipped: 'sem_webhook' };

  const client = await db();
  const { data, error } = await client
    .from('ticket_events')
    .select('id,sequence,kind,body,author_name,from_status,to_status,created_at,tickets!inner(id,number,external_ref,title,status,priority,system)')
    .eq('tickets.system', system)
    .eq('is_public', true)
    .or('author_type.eq.equipe,kind.eq.status') // respostas da equipe + toda mudança de status (inclui aprovação e encerramento automático)
    .in('kind', ['mensagem', 'status'])
    .gt('sequence', hook.last_sequence)
    .order('sequence')
    .limit(BATCH);
  if (error) return { delivered: 0, pending: true, error: error.message };
  const rows = (data ?? []) as unknown as Row[];
  if (!rows.length) return { delivered: 0, pending: false, error: '' };

  // Agrupa eventos seguidos do mesmo chamado em uma entrega só.
  const groups: Row[][] = [];
  for (const r of rows) {
    const last = groups.at(-1);
    if (last && last[0]!.tickets.id === r.tickets.id) last.push(r);
    else groups.push([r]);
  }

  let cursor = hook.last_sequence;
  let delivered = 0;
  let lastError = '';
  let lastStatus: number | null = hook.last_status;
  const { attachmentsByEvents } = await import('./attachments.server');
  const filesOf = await attachmentsByEvents(rows.filter((r) => r.kind === 'mensagem').map((r) => r.id));
  for (const group of groups) {
    const t = group[0]!.tickets;
    const payload: WebhookPayload = {
      type: 'chamado.atualizado',
      system,
      sent_at: new Date().toISOString(),
      ticket: { id: t.id, number: t.number, external_ref: t.external_ref, title: t.title, status: t.status, priority: t.priority },
      events: group.map((e) => ({
        id: e.id, sequence: e.sequence, kind: e.kind as 'mensagem' | 'status', body: e.body, author_name: e.author_name || 'Equipe IAX',
        from_status: e.from_status, to_status: e.to_status, created_at: e.created_at, attachments: filesOf.get(e.id) ?? [],
      })),
    };
    const r = await postSigned(hook.url, hook.secret, 'chamado.atualizado', payload);
    lastStatus = r.status;
    await logDelivery({ system, kind: 'chamado.atualizado', ticket_number: t.number, events: group.length, status: r.status, ok: r.ok, error: r.error, ms: r.ms });
    if (!r.ok) {
      lastError = r.error;
      console.warn('[webhook] falhou', system, `#${t.number}`, r.error);
      break; // mantém a ordem: não pula para o próximo chamado
    }
    cursor = group.at(-1)!.sequence;
    delivered += group.length;
  }

  await client
    .from('support_webhooks')
    .update({ last_sequence: cursor, last_status: lastStatus, last_error: lastError, last_sent_at: new Date().toISOString() })
    .eq('system', system)
    .eq('last_sequence', hook.last_sequence); // evita retroceder se outra entrega correu em paralelo
  return { delivered, pending: Boolean(lastError) || rows.length === BATCH, error: lastError };
}

export async function deliveries(system: string) {
  const { data, error } = await (await db())
    .from('support_webhook_deliveries')
    .select('id,created_at,kind,ticket_number,events,status,ok,error,ms')
    .eq('system', system)
    .order('created_at', { ascending: false })
    .limit(15);
  if (error) return [];
  return data as { id: string; created_at: string; kind: string; ticket_number: number | null; events: number; status: number; ok: boolean; error: string; ms: number }[];
}

export { logDelivery };

/** Reenvia o STATUS ATUAL dos chamados (o IAX Funil é a fonte da verdade). Corrige divergências,
 *  ex.: o outro sistema fechou localmente um chamado que continua aberto aqui. */
export async function resyncStatuses(system: string): Promise<{ sent: number; failed: number; error: string }> {
  const hook = await getWebhook(system);
  if (!hook?.url || !hook.secret) return { sent: 0, failed: 0, error: 'Salve a URL do webhook primeiro.' };
  const since = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const { data, error } = await (await db())
    .from('tickets')
    .select('id,number,external_ref,title,status,priority,updated_at')
    .eq('system', system)
    .or(`status.neq.fechado,updated_at.gte.${since}`)
    .order('updated_at', { ascending: false })
    .limit(200);
  if (error) return { sent: 0, failed: 0, error: error.message };
  let sent = 0;
  let failed = 0;
  let lastError = '';
  for (const t of (data ?? []) as WebhookPayload['ticket'][]) {
    const payload: WebhookPayload & { sync: true } = {
      type: 'chamado.atualizado',
      sync: true,
      system,
      sent_at: new Date().toISOString(),
      ticket: { id: t.id, number: t.number, external_ref: t.external_ref, title: t.title, status: t.status, priority: t.priority },
      events: [],
    };
    const r = await postSigned(hook.url, hook.secret, 'chamado.atualizado', payload);
    if (r.ok) sent++;
    else {
      failed++;
      lastError = r.error;
    }
  }
  await logDelivery({ system, kind: 'sincronizar', events: sent, status: failed ? 0 : 200, ok: failed === 0, error: failed ? `${failed} falha(s): ${lastError}` : '', ms: 0 });
  return { sent, failed, error: failed ? lastError : '' };
}
