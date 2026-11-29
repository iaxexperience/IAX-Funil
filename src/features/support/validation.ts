import { z } from 'zod';
import { ticketChannels, ticketPriorities, ticketStatuses } from './model';

const trimmed = (max: number) => z.string().trim().max(max);
export const CreateTicket = z.object({
  title: trimmed(200).min(3),
  description: trimmed(10_000).default(''),
  category: trimmed(60).min(1).default('Suporte'),
  priority: z.enum(ticketPriorities).default('média'),
  external_ref: trimmed(120).min(1).optional(),
  requester: z.object({
    name: trimmed(120).default(''),
    email: z.union([z.string().trim().email().max(160), z.literal('')]).default(''),
    phone: trimmed(40).default(''),
    company: trimmed(160).default(''),
  }).default({ name: '', email: '', phone: '', company: '' }),
  metadata: z.record(z.string().max(100), z.unknown()).default({}),
  /** Como o chamado foi aberto no sistema de origem: pelo assistente Leo, por formulário manual ou integração automática. */
  channel: z.enum(ticketChannels).default('api'),
  /** Resumo do problema escrito pelo Leo (opcional). */
  ai_summary: trimmed(2000).optional(),
  /** Conversa do cliente com o Leo antes de abrir o chamado (opcional, até 100 mensagens). */
  conversation: z
    .array(z.object({ role: z.enum(['cliente', 'leo']), text: trimmed(4000).min(1), at: z.string().datetime({ offset: true }).optional() }))
    .max(100)
    .optional(),
});
export const CreateMessage = z.object({ body: trimmed(10_000).min(1), author_name: trimmed(120).default('') });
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