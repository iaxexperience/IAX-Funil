/* Server-only; imported dynamically inside authenticated API handlers. */
import { z } from 'zod';
import { supabaseAdmin } from '@/integrations/supabase/client.server';
import { sha256Hex, ticketOrigin, type ApiClient, type Ticket, type TicketEvent } from './model';
export { CreateTicket, CreateMessage, ListQuery, NotificationQuery, Evaluation } from './validation';
import type { CreateTicket, CreateMessage, ListQuery, NotificationQuery, Evaluation } from './validation';

export function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}
export function apiError(status: number, code: string, message: string, details?: unknown) {
  return json({ error: { code, message, ...(details ? { details } : {}) } }, status);
}
export async function authenticate(request: Request): Promise<{ client: ApiClient } | { response: Response }> {
  const match = /^Bearer\s+(iax_live_[A-Za-z0-9]{40})$/.exec((request.headers.get('authorization') ?? '').trim());
  const key = match?.[1];
  if (!key) { console.warn('[api/chamados] 401 sem chave válida no cabeçalho', request.method, new URL(request.url).pathname, (request.headers.get('authorization') ?? '').trim() ? 'formato inesperado' : 'cabeçalho ausente'); }
  if (!key) return { response: apiError(401, 'unauthorized', 'Envie a chave do sistema no cabeçalho Authorization: Bearer.') };
  const hash = await sha256Hex(key);
  let found;
  try {
    found = await supabaseAdmin.from('api_clients').select('id,system,name,key_prefix,active,created_at,last_used_at').eq('key_hash', hash).maybeSingle();
  } catch (e) {
    // Ex.: SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY ausentes no servidor. Não expõe detalhes ao cliente.
    console.error('[api/chamados] configuração do servidor', e instanceof Error ? e.message : e);
    return { response: apiError(503, 'server_not_configured', 'Serviço de chamados indisponível: servidor sem configuração do banco.') };
  }
  const { data, error } = found;
  if (error) {
    console.error('[api/chamados] auth', error.code, error.message);
    return { response: apiError(503, 'unavailable', 'Serviço de chamados indisponível.') };
  }
  if (!data?.active) console.warn('[api/chamados] 401', data ? `chave revogada (${data.system})` : 'chave não cadastrada', key.slice(0, 13));
  if (!data?.active) return { response: apiError(401, 'unauthorized', 'Chave inválida ou revogada.') };
  // Await: unconsumed query builders never execute and background work can be cancelled.
  await supabaseAdmin.from('api_clients').update({ last_used_at: new Date().toISOString() }).eq('id', data.id);
  return { client: data };
}
export async function readJson(request: Request, maxBytes = 512_000): Promise<{ body: unknown } | { response: Response }> {
  // Content-Type não é exigido: alguns clientes mandam text/plain com JSON no corpo.
  const reader = request.body?.getReader();
  if (!reader) return { response: apiError(400, 'invalid_json', 'Envie um corpo JSON válido.') };
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const result = await reader.read();
    if (result.done) break;
    size += result.value.byteLength;
    if (size > maxBytes) { await reader.cancel(); return { response: apiError(413, 'payload_too_large', `Limite de ${Math.round(maxBytes / 1_000_000) || 0.5} MB excedido. Para arquivos grandes use POST /chamados/{id}/anexos.`) }; }
    chunks.push(result.value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  try { return { body: JSON.parse(new TextDecoder().decode(bytes)) }; }
  catch { console.warn('[api/chamados] 400 JSON inválido'); return { response: apiError(400, 'invalid_json', 'JSON inválido.') }; }
}
export function zodDetails(error: z.ZodError) { return error.issues.map(i => ({ field: i.path.join('.'), message: i.message })); }
export function publicEvent(e: TicketEvent) {
  return { id: e.id, sequence: e.sequence, ticket_id: e.ticket_id, kind: e.kind, author_type: e.author_type, body: e.body, from_status: e.from_status, to_status: e.to_status, created_at: e.created_at };
}
export function publicTicket(t: Ticket, events?: TicketEvent[]) {
  // Do not export requester contacts, private metadata, assignment or internal notes.
  return { id: t.id, number: t.number, system: t.system, channel: ticketOrigin(t.metadata).channel, external_ref: t.external_ref, title: t.title, description: t.description, category: t.category, priority: t.priority, status: t.status, first_response_at: t.first_response_at, resolved_at: t.resolved_at, created_at: t.created_at, updated_at: t.updated_at, ...(events ? { events: events.filter(e => e.is_public).map(publicEvent) } : {}) };
}
export async function createTicket(client: ApiClient, input: z.infer<typeof CreateTicket>) {
  return createTicketForSystem(client.system, input);
}
/** Grava origem (Leo/manual/API), resumo e conversa do Leo em metadata e cria o chamado. */
export async function createTicketForSystem(system: string, input: z.infer<typeof CreateTicket>, extra: Record<string, unknown> = {}) {
  const { channel, ai_summary, conversation, attachments: _attachments, ...rest } = input; // anexos são gravados à parte (Storage)
  const metadata = { ...rest.metadata, origem: channel, ...(ai_summary ? { resumo_leo: ai_summary } : {}), ...(conversation?.length ? { conversa_leo: conversation } : {}), ...extra };
  const description = rest.description || ai_summary || '';
  const { data, error } = await supabaseAdmin.rpc('support_create_ticket', { _system: system, _input: JSON.parse(JSON.stringify({ ...rest, description, metadata })) });
  if (error) throw new Error(error.message);
  return data as unknown as { ticket: Ticket; created: boolean };
}
export async function listTickets(client: ApiClient, q: z.infer<typeof ListQuery>) {
  let query = supabaseAdmin.from('tickets').select('*').eq('system', client.system).order('created_at', { ascending: false }).limit(q.limit);
  if (q.status) query = query.eq('status', q.status);
  if (q.external_ref) query = query.eq('external_ref', q.external_ref);
  if (q.before) query = query.lt('created_at', q.before);
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return (data ?? []) as Ticket[];
}
/** Aceita o número (1012), o id (uuid) ou o id do seu sistema com o prefixo "ref:" (ex.: ref:FF-123). */
export async function findTicket(client: ApiClient, rawId: string) {
  const id = decodeURIComponent(rawId).trim();
  const ref = /^ref:/i.test(id) ? id.slice(4).trim() : null;
  const isNumber = !ref && /^\d{1,12}$/.test(id);
  const isUuid = !ref && !isNumber && z.uuid().safeParse(id).success;
  const column = ref ? 'external_ref' : isNumber ? 'number' : isUuid ? 'id' : 'external_ref';
  const value = ref ?? id;
  if (!value || value.length > 120) return null;
  const { data, error } = await supabaseAdmin.from('tickets').select('*').eq('system', client.system).eq(column, value).maybeSingle();
  if (error) throw new Error(error.message);
  return data as Ticket | null;
}
export async function ticketEvents(id: string) {
  const { data, error } = await supabaseAdmin.from('ticket_events').select('*').eq('ticket_id', id).eq('is_public', true).order('sequence');
  if (error) throw new Error(error.message);
  return (data ?? []) as TicketEvent[];
}
export async function addSystemMessage(client: ApiClient, ticket: Ticket, input: z.infer<typeof CreateMessage>) {
  const { data, error } = await supabaseAdmin.rpc('support_system_message', { _system: client.system, _ticket: ticket.id, _body: input.body, _author: input.author_name || client.name });
  if (error) throw new Error(error.message);
  return data as unknown as TicketEvent;
}
export async function notifications(client: ApiClient, q: z.infer<typeof NotificationQuery>) {
  const { data, error } = await supabaseAdmin.from('ticket_events').select('*,tickets!inner(system,number,external_ref,status)').eq('tickets.system', client.system).eq('is_public', true).or('author_type.eq.equipe,kind.eq.status').in('kind', ['mensagem', 'status']).gt('sequence', q.after).order('sequence').limit(q.limit);
  if (error) throw new Error(error.message);
  const rows = data ?? [];
  const { attachmentsByEvents } = await import('./attachments.server');
  const filesOf = await attachmentsByEvents(rows.filter((e) => e.kind === 'mensagem').map((e) => e.id));
  return { data: rows.map(e => ({ ...publicEvent(e as TicketEvent), number: e.tickets.number, external_ref: e.tickets.external_ref, status: e.tickets.status, attachments: filesOf.get(e.id) ?? [] })), next_cursor: rows.at(-1)?.sequence ?? q.after, has_more: rows.length === q.limit };
}

/** Avaliação do cliente:
 *  aprovado            → Fechado (chat trancado).
 *  parcial / rejeitado → reabre (Em andamento), sobe a prioridade para pelo menos "alta" e alerta o suporte
 *                        (sino de notificações + aviso no chamado). */
export async function evaluateTicket(client: ApiClient, ticket: Ticket, input: z.infer<typeof Evaluation>): Promise<{ ticket: Ticket } | { error: string; message: string }> {
  const author = input.author_name || client.name;
  const note = input.comentario ? `: ${input.comentario}` : '.';
  const metadata = (ticket.metadata ?? {}) as Record<string, unknown>;
  const avaliacao = { resultado: input.resultado, em: new Date().toISOString(), ...(input.comentario ? { comentario: input.comentario } : {}) };
  if (input.resultado === 'aprovado') {
    if (ticket.status === 'fechado') return { ticket }; // repetir é seguro
    // Resolvido → aprovação da solução. Outro status → o cliente (ou o Leo, a pedido dele) encerrou o chamado.
    const text = ticket.status === 'resolvido' ? `✅ Cliente aprovou a solução${note}` : `✅ Cliente encerrou o chamado${note}`;
    const ev = await supabaseAdmin.from('ticket_events').insert({ ticket_id: ticket.id, kind: 'mensagem', author_type: 'sistema', author_name: author, body: text, is_public: true });
    if (ev.error) throw new Error(ev.error.message);
    const up = await supabaseAdmin.from('tickets').update({ status: 'fechado', metadata: { ...metadata, avaliacao } as never }).eq('id', ticket.id).select('*').single();
    if (up.error) throw new Error(up.error.message);
    return { ticket: up.data as Ticket };
  }
  if (ticket.status === 'fechado') return { error: 'ticket_closed', message: 'Este chamado já foi encerrado. Abra um novo chamado.' };
  const label = input.resultado === 'parcial' ? '⚠️ Cliente aprovou EM PARTES' : '❌ Cliente REJEITOU a solução';
  // A mensagem gera o alerta no sino do suporte; o status vira "Parcialmente resolvido" ou "Reprovado" (chamado reaberto).
  const ev = await supabaseAdmin.from('ticket_events').insert({ ticket_id: ticket.id, kind: 'mensagem', author_type: 'sistema', author_name: author, body: `${label}${note} Chamado reaberto automaticamente.`, is_public: true });
  if (ev.error) throw new Error(ev.error.message);
  const priority = ticket.priority === 'urgente' ? 'urgente' : 'alta';
  const status = input.resultado === 'parcial' ? 'parcial' : 'reprovado';
  const up = await supabaseAdmin
    .from('tickets')
    .update({ status, priority, metadata: { ...metadata, avaliacao: { ...avaliacao, alerta: true } } as never })
    .eq('id', ticket.id)
    .select('*')
    .single();
  if (up.error) throw new Error(up.error.message);
  return { ticket: up.data as Ticket };
}

/* ---------------- Anexos ---------------- */
/** Limite do corpo JSON quando há anexos em base64 (10 arquivos de até 10 MB cabem em multipart; em JSON, até ~25 MB). */
export const JSON_WITH_ATTACHMENTS_MAX = 25_000_000;

export function attachmentErrorResponse(error: unknown) {
  if (error && typeof error === 'object' && 'code' in error && typeof (error as { code: unknown }).code === 'string' && String((error as { code: string }).code).startsWith('attachment')) {
    const e = error as { code: string; message: string };
    const status = e.code === 'attachment_too_large' ? 413 : e.code === 'attachments_not_configured' ? 503 : 422;
    console.warn('[api/chamados] anexo recusado', e.code, e.message);
    return apiError(status, e.code, e.message);
  }
  if (error && typeof error === 'object' && 'code' in error && (error as { code: string }).code === 'too_many_attachments') {
    return apiError(422, 'too_many_attachments', (error as unknown as { message: string }).message);
  }
  return null;
}

/** Abre o chamado e grava os anexos na mensagem de abertura. Valida/baixa os anexos ANTES de criar o chamado. */
export async function createTicketWithAttachments(client: ApiClient, input: z.infer<typeof CreateTicket>) {
  const att = await import('./attachments.server');
  const files = await att.resolveInputs(input.attachments);
  const result = await createTicketForSystem(client.system, input);
  let attachments: Awaited<ReturnType<typeof att.storeAttachments>> = [];
  if (result.created && files.length) {
    const { data: ev } = await supabaseAdmin.from('ticket_events').select('id').eq('ticket_id', result.ticket.id).eq('kind', 'criado').maybeSingle();
    attachments = await att.storeAttachments(result.ticket.id, ev?.id ?? null, files, 'sistema');
  }
  return { ...result, attachments };
}

/** Mensagem do sistema de origem com anexos (texto opcional quando há anexo). */
export async function addSystemMessageWithAttachments(client: ApiClient, ticket: Ticket, input: z.infer<typeof CreateMessage>) {
  const att = await import('./attachments.server');
  const files = await att.resolveInputs(input.attachments);
  const body = input.body || `📎 ${files.length} anexo${files.length === 1 ? '' : 's'}`;
  const event = await addSystemMessage(client, ticket, { ...input, body });
  const attachments = await att.storeAttachments(ticket.id, event.id, files, 'sistema');
  return { event, attachments };
}

/** Grava arquivos de um upload multipart como uma mensagem do sistema de origem. */
export async function addSystemUpload(client: ApiClient, ticket: Ticket, files: File[], body: string, author: string) {
  const att = await import('./attachments.server');
  const ready = await att.fromFormFiles(files);
  if (!ready.length) throw Object.assign(new Error('Envie pelo menos um arquivo no campo "file".'), { code: 'attachment_invalid' });
  const text = body || `📎 ${ready.length} anexo${ready.length === 1 ? '' : 's'}`;
  const event = await addSystemMessage(client, ticket, { body: text, author_name: author, attachments: undefined });
  const attachments = await att.storeAttachments(ticket.id, event.id, ready, 'sistema');
  return { event, attachments };
}

export async function ticketAttachmentsPublic(ticketId: string) {
  const att = await import('./attachments.server');
  return (await att.signedAttachments(ticketId)).map(att.publicAttachment);
}
