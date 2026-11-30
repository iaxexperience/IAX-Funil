import { z } from 'zod';
import { ticketChannels, ticketPriorities, ticketStatuses } from './model';

const trimmed = (max: number) => z.string().trim().max(max);
/* Tolerância: outros sistemas mandam variações comuns (sem acento, em inglês, nulos). Normaliza em vez de recusar. */
const plain = (v: unknown) => (typeof v === 'string' ? v.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '') : v);
const priorityAlias: Record<string, string> = { baixa: 'baixa', low: 'baixa', media: 'média', medio: 'média', normal: 'média', medium: 'média', alta: 'alta', high: 'alta', urgente: 'urgente', urgent: 'urgente', critica: 'urgente', critical: 'urgente' };
const channelAlias: Record<string, string> = { leo: 'leo', assistente: 'leo', ia: 'leo', ai: 'leo', bot: 'leo', manual: 'manual', formulario: 'manual', form: 'manual', api: 'api', automatico: 'api' };
const roleAlias: Record<string, string> = { cliente: 'cliente', user: 'cliente', usuario: 'cliente', customer: 'cliente', client: 'cliente', leo: 'leo', assistant: 'leo', assistente: 'leo', bot: 'leo', ai: 'leo', ia: 'leo' };
const nullToUndef = (v: unknown) => (v === null ? undefined : v);
const str = (v: unknown) => (v === null || v === undefined ? undefined : typeof v === 'number' ? String(v) : v);
const safeEmail = (v: unknown) => (typeof v === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim()) ? v.trim() : '');

/** Anexo enviado por outro sistema: arquivo em base64 OU link https para o IAX Funil baixar (até 10 MB cada). */
export const AttachmentInput = z.object({
  name: z.preprocess((v) => (typeof v === 'string' && v.trim() ? v : 'arquivo'), z.string().trim().max(200)),
  content_type: z.preprocess((v) => (v === null || v === '' ? undefined : v), z.string().trim().max(120).optional()),
  data_base64: z.preprocess((v) => (v === null || v === '' ? undefined : v), z.string().max(14_500_000).optional()),
  url: z.preprocess((v) => (v === null || v === '' ? undefined : v), z.string().trim().max(2000).optional()),
}).refine((a) => Boolean(a.data_base64 || a.url), { message: 'Envie data_base64 ou url em cada anexo.' });
const Attachments = z.preprocess((v) => (v === null ? undefined : v), z.array(AttachmentInput).max(10, 'No máximo 10 anexos por vez.').optional());

export const CreateTicket = z.object({
  title: z.preprocess((v) => (typeof v === 'string' ? v.trim().slice(0, 200) : v), trimmed(200).min(3)),
  description: z.preprocess(str, trimmed(10_000).default('')),
  category: z.preprocess((v) => (v === null || v === '' ? undefined : v), trimmed(60).min(1).default('Suporte')),
  priority: z.preprocess((v) => { const k = plain(v); return typeof k === 'string' ? (priorityAlias[k] ?? 'média') : undefined; }, z.enum(ticketPriorities).default('média')),
  external_ref: z.preprocess((v) => { const x = str(v); return x === '' ? undefined : x; }, trimmed(120).min(1).optional()),
  requester: z.object({
    name: z.preprocess((v) => str(v) ?? '', trimmed(120)),
    email: z.preprocess(safeEmail, z.string().max(160)),
    phone: z.preprocess((v) => str(v) ?? '', trimmed(40)),
    company: z.preprocess((v) => str(v) ?? '', trimmed(160)),
  }).default({ name: '', email: '', phone: '', company: '' }).catch({ name: '', email: '', phone: '', company: '' }),
  metadata: z.preprocess(nullToUndef, z.record(z.string().max(100), z.unknown()).default({})).catch({}),
  /** Como o chamado foi aberto no sistema de origem: pelo assistente Leo, por formulário manual ou integração automática. */
  channel: z.preprocess((v) => { const k = plain(v); return typeof k === 'string' ? (channelAlias[k] ?? 'api') : undefined; }, z.enum(ticketChannels).default('api')),
  /** Resumo do problema escrito pelo Leo (opcional). */
  ai_summary: z.preprocess((v) => { const x = str(v); return typeof x === 'string' ? x.slice(0, 2000) : x; }, trimmed(2000).optional()).catch(undefined),
  /** Imagens e arquivos (prints, PDFs…). */
  attachments: Attachments,
  /** Conversa do cliente com o Leo antes de abrir o chamado (opcional, até 100 mensagens). */
  conversation: z
    .array(z.object({ role: z.preprocess((v) => roleAlias[String(plain(v))] ?? 'cliente', z.enum(['cliente', 'leo'])), text: z.preprocess((v) => (typeof v === 'string' ? v.slice(0, 4000) : v), trimmed(4000).min(1)), at: z.string().datetime({ offset: true }).optional().catch(undefined) }))
    .transform((list) => list.slice(-100))
    .optional()
    .catch(undefined),
});
export const CreateMessage = z
  .object({ body: z.preprocess((v) => (v === null || v === undefined ? '' : v), trimmed(10_000)), author_name: z.preprocess((v) => (v === null || v === undefined ? '' : v), trimmed(120)), attachments: Attachments })
  .refine((m) => m.body.length > 0 || Boolean(m.attachments?.length), { message: 'Envie body (texto) ou pelo menos um anexo.', path: ['body'] });
export const ListQuery = z.object({
  status: z.enum(ticketStatuses).optional(), external_ref: trimmed(120).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  before: z.string().datetime({ offset: true }).optional(),
});
export const NotificationQuery = z.object({
  after: z.coerce.number().int().min(0).max(Number.MAX_SAFE_INTEGER).default(0),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
export const ClientInput = z.object({ system: z.string().regex(/^[a-z0-9][a-z0-9-]{1,39}$/), name: trimmed(120).min(2) });

/** Avaliação do cliente sobre a solução (chamado Resolvido): aprovado | parcial | rejeitado. Aceita variações comuns. */
const resultadoAlias: Record<string, 'aprovado' | 'parcial' | 'rejeitado'> = {
  aprovado: 'aprovado', aprovar: 'aprovado', sim: 'aprovado', true: 'aprovado', ok: 'aprovado', approved: 'aprovado',
  parcial: 'parcial', aprovado_em_partes: 'parcial', 'aprovado em partes': 'parcial', em_partes: 'parcial', partial: 'parcial',
  rejeitado: 'rejeitado', rejeitar: 'rejeitado', reprovado: 'rejeitado', nao: 'rejeitado', 'não': 'rejeitado', false: 'rejeitado', rejected: 'rejeitado',
};
export const Evaluation = z
  .object({
    resultado: z.unknown().optional(),
    aprovado: z.unknown().optional(),
    comentario: z.preprocess((v) => (v === null ? undefined : v), z.string().trim().max(2000).optional()),
    author_name: z.preprocess((v) => (v === null ? undefined : v), z.string().trim().max(120).optional()),
  })
  .transform((v, ctx) => {
    const raw = v.resultado ?? v.aprovado;
    const key = typeof raw === 'boolean' ? String(raw) : typeof raw === 'string' ? raw.trim().toLowerCase() : '';
    const resultado = resultadoAlias[key];
    if (!resultado) {
      ctx.addIssue({ code: 'custom', path: ['resultado'], message: 'Use resultado: "aprovado", "parcial" ou "rejeitado".' });
      return z.NEVER;
    }
    return { resultado, comentario: v.comentario, author_name: v.author_name };
  });
