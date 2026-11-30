/* Anexos dos chamados (somente servidor; importe dentro de handlers).
   Os arquivos ficam no bucket privado "chamados-anexos"; quem vê o chamado recebe links assinados temporários. */
import type { SupabaseClient } from '@supabase/supabase-js';

export const BUCKET = 'chamados-anexos';
export const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB por arquivo
export const MAX_FILES = 10; // por mensagem
const URL_TIMEOUT_MS = 15_000;

/** Tipos bloqueados (executáveis e páginas que poderiam rodar código). */
const BLOCKED_EXT = /\.(exe|msi|bat|cmd|com|scr|ps1|vbs|js|mjs|jar|sh|apk|dll|html?|xhtml|php|asp|aspx)$/i;
const BLOCKED_MIME = /^(application\/(x-msdownload|x-msdos-program|x-sh|javascript|x-httpd-php)|text\/(html|javascript))/i;

export type AttachmentInput = { name: string; content_type?: string | undefined; data_base64?: string | undefined; url?: string | undefined };
export type IncomingFile = { name: string; type: string; bytes: Uint8Array };
export type AttachmentRow = {
  id: string; ticket_id: string; event_id: string | null; name: string; content_type: string; size_bytes: number; storage_path: string; uploaded_by: string; created_at: string;
};
export type SignedAttachment = Omit<AttachmentRow, 'storage_path'> & { url: string; is_image: boolean };

export class AttachmentError extends Error {
  constructor(public code: string, message: string) {
    super(message);
  }
}

async function db() {
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  return supabaseAdmin as unknown as SupabaseClient; // tabela nova fora dos tipos gerados
}

export function missingAttachmentsTable(error: { code?: string; message: string } | null) {
  return Boolean(error && (error.code === 'PGRST205' || error.code === '42P01' || /does not exist|could not find|bucket not found/i.test(error.message)));
}

/** Nome seguro para o caminho no Storage (o nome original fica salvo na tabela). */
function safeName(name: string) {
  const base = name.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');
  return (base || 'arquivo').slice(-80);
}

function guessType(name: string, given?: string) {
  if (given && given !== 'application/octet-stream') return given.slice(0, 120);
  const ext = name.toLowerCase().split('.').pop() ?? '';
  const map: Record<string, string> = {
    png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', heic: 'image/heic', svg: 'image/svg+xml',
    pdf: 'application/pdf', txt: 'text/plain', csv: 'text/csv', json: 'application/json', xml: 'application/xml', zip: 'application/zip',
    doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    ppt: 'application/vnd.ms-powerpoint', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    mp4: 'video/mp4', mov: 'video/quicktime', mp3: 'audio/mpeg', ogg: 'audio/ogg', wav: 'audio/wav', m4a: 'audio/mp4',
  };
  return map[ext] ?? 'application/octet-stream';
}

function check(file: IncomingFile) {
  if (!file.bytes.byteLength) throw new AttachmentError('attachment_empty', `O anexo "${file.name}" está vazio.`);
  if (file.bytes.byteLength > MAX_FILE_BYTES) throw new AttachmentError('attachment_too_large', `O anexo "${file.name}" passa de 10 MB.`);
  if (BLOCKED_EXT.test(file.name) || BLOCKED_MIME.test(file.type)) throw new AttachmentError('attachment_type_blocked', `Tipo de arquivo não permitido: "${file.name}".`);
}

function decodeBase64(data: string) {
  const clean = data.replace(/^data:[^;,]*(;[^,]*)?,/, '').replace(/\s+/g, '');
  if (!/^[A-Za-z0-9+/_-]*={0,2}$/.test(clean)) throw new AttachmentError('attachment_invalid', 'data_base64 inválido.');
  const bin = atob(clean.replace(/-/g, '+').replace(/_/g, '/'));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

/** Baixa um anexo informado por link (https, até 10 MB, 15 s). */
async function download(url: string, name: string): Promise<IncomingFile> {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new AttachmentError('attachment_invalid', `Link inválido no anexo "${name}".`);
  }
  if (parsed.protocol !== 'https:') throw new AttachmentError('attachment_invalid', `Use link https:// no anexo "${name}".`);
  if (/^(localhost|127\.|10\.|192\.168\.|169\.254\.|0\.|\[)/i.test(parsed.hostname)) throw new AttachmentError('attachment_invalid', `Link não permitido no anexo "${name}".`);
  let res: Response;
  try {
    res = await fetch(parsed, { signal: AbortSignal.timeout(URL_TIMEOUT_MS), redirect: 'follow' });
  } catch {
    throw new AttachmentError('attachment_download_failed', `Não foi possível baixar o anexo "${name}".`);
  }
  if (!res.ok || !res.body) throw new AttachmentError('attachment_download_failed', `O link do anexo "${name}" respondeu HTTP ${res.status}.`);
  if (Number(res.headers.get('content-length') ?? 0) > MAX_FILE_BYTES) throw new AttachmentError('attachment_too_large', `O anexo "${name}" passa de 10 MB.`);
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const r = await reader.read();
    if (r.done) break;
    size += r.value.byteLength;
    if (size > MAX_FILE_BYTES) {
      await reader.cancel();
      throw new AttachmentError('attachment_too_large', `O anexo "${name}" passa de 10 MB.`);
    }
    chunks.push(r.value);
  }
  const bytes = new Uint8Array(size);
  let off = 0;
  for (const c of chunks) {
    bytes.set(c, off);
    off += c.byteLength;
  }
  return { name, type: (res.headers.get('content-type') ?? '').split(';')[0]!.trim(), bytes };
}

/** Converte os anexos do JSON (base64 ou link) em arquivos prontos, validando tudo antes de gravar. */
export async function resolveInputs(list: AttachmentInput[] | undefined): Promise<IncomingFile[]> {
  if (!list?.length) return [];
  if (list.length > MAX_FILES) throw new AttachmentError('too_many_attachments', `Envie no máximo ${MAX_FILES} anexos por vez.`);
  const files: IncomingFile[] = [];
  for (const a of list) {
    const name = (a.name || 'arquivo').trim().slice(0, 200);
    let file: IncomingFile;
    if (a.data_base64) file = { name, type: a.content_type ?? '', bytes: decodeBase64(a.data_base64) };
    else if (a.url) file = await download(a.url, name);
    else throw new AttachmentError('attachment_invalid', `O anexo "${name}" precisa de data_base64 ou url.`);
    file.type = guessType(name, a.content_type || file.type);
    check(file);
    files.push(file);
  }
  return files;
}

/** Converte arquivos de um upload multipart. */
export async function fromFormFiles(list: File[]): Promise<IncomingFile[]> {
  if (list.length > MAX_FILES) throw new AttachmentError('too_many_attachments', `Envie no máximo ${MAX_FILES} anexos por vez.`);
  const files: IncomingFile[] = [];
  for (const f of list) {
    const name = (f.name || 'arquivo').slice(0, 200);
    const file = { name, type: guessType(name, f.type), bytes: new Uint8Array(await f.arrayBuffer()) };
    check(file);
    files.push(file);
  }
  return files;
}

/** Grava os arquivos no Storage e registra na tabela. */
export async function storeAttachments(ticketId: string, eventId: string | null, files: IncomingFile[], uploadedBy: 'sistema' | 'equipe'): Promise<AttachmentRow[]> {
  if (!files.length) return [];
  const client = await db();
  const rows: AttachmentRow[] = [];
  for (const f of files) {
    const path = `${ticketId}/${crypto.randomUUID()}-${safeName(f.name)}`;
    const up = await client.storage.from(BUCKET).upload(path, f.bytes, { contentType: f.type, upsert: false });
    if (up.error) {
      if (missingAttachmentsTable(up.error)) throw new AttachmentError('attachments_not_configured', 'Anexos ainda não configurados: rode docs/supabase/chamados-anexos.sql no Supabase.');
      throw new Error(up.error.message);
    }
    const ins = await client
      .from('ticket_attachments')
      .insert({ ticket_id: ticketId, event_id: eventId, name: f.name, content_type: f.type, size_bytes: f.bytes.byteLength, storage_path: path, uploaded_by: uploadedBy })
      .select('*')
      .single();
    if (ins.error) {
      await client.storage.from(BUCKET).remove([path]);
      if (missingAttachmentsTable(ins.error)) throw new AttachmentError('attachments_not_configured', 'Anexos ainda não configurados: rode docs/supabase/chamados-anexos.sql no Supabase.');
      throw new Error(ins.error.message);
    }
    rows.push(ins.data as AttachmentRow);
  }
  return rows;
}

/** Lista os anexos de um chamado com links assinados (padrão: 1 hora). */
export async function signedAttachments(ticketId: string, expiresIn = 3600): Promise<SignedAttachment[]> {
  const client = await db();
  const { data, error } = await client.from('ticket_attachments').select('*').eq('ticket_id', ticketId).order('created_at');
  if (error || !data?.length) return [];
  const rows = data as AttachmentRow[];
  const signed = await client.storage.from(BUCKET).createSignedUrls(rows.map((r) => r.storage_path), expiresIn);
  const urlOf = new Map((signed.data ?? []).map((s) => [s.path, s.signedUrl]));
  return rows.map(({ storage_path, ...r }) => ({ ...r, url: urlOf.get(storage_path) ?? '', is_image: r.content_type.startsWith('image/') }));
}

/** Formato público (API/webhook): sem caminho interno. */
export function publicAttachment(a: SignedAttachment) {
  return { id: a.id, event_id: a.event_id, name: a.name, content_type: a.content_type, size_bytes: a.size_bytes, url: a.url, created_at: a.created_at };
}

/** Anexos agrupados por mensagem, com links assinados (padrão: 7 dias, para o outro sistema copiar). */
export async function attachmentsByEvents(eventIds: string[], expiresIn = 7 * 86_400) {
  const out = new Map<string, ReturnType<typeof publicAttachment>[]>();
  if (!eventIds.length) return out;
  try {
    const client = await db();
    const { data, error } = await client.from('ticket_attachments').select('*').in('event_id', eventIds).order('created_at');
    if (error || !data?.length) return out;
    const rows = data as AttachmentRow[];
    const signed = await client.storage.from(BUCKET).createSignedUrls(rows.map((r) => r.storage_path), expiresIn);
    const urlOf = new Map((signed.data ?? []).map((s) => [s.path, s.signedUrl]));
    for (const { storage_path, ...r } of rows) {
      const item = publicAttachment({ ...r, url: urlOf.get(storage_path) ?? '', is_image: r.content_type.startsWith('image/') });
      out.set(r.event_id!, [...(out.get(r.event_id!) ?? []), item]);
    }
  } catch {
    /* sem tabela de anexos: segue sem anexos */
  }
  return out;
}
