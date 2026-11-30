/* Tipos e regras da API de chamados (seguro para navegador e servidor). */

export const ticketStatuses = ['aberto', 'em_andamento', 'aguardando_cliente', 'resolvido', 'parcial', 'reprovado', 'fechado'] as const;
export const ticketPriorities = ['baixa', 'média', 'alta', 'urgente'] as const;
/** Origem do chamado no sistema de origem (fica em metadata.origem). */
export const ticketChannels = ['leo', 'manual', 'api'] as const;
export type TicketChannel = (typeof ticketChannels)[number];
export const channelLabel: Record<TicketChannel, string> = { leo: 'Leo · IA', manual: 'Manual', api: 'Integração' };
export type LeoMessage = { role: 'cliente' | 'leo'; text: string; at?: string };
/** Lê origem, resumo e conversa do Leo gravados em metadata. */
export function ticketOrigin(metadata: Record<string, unknown> | null | undefined) {
  const m = metadata ?? {};
  const channel = (ticketChannels as readonly string[]).includes(String(m['origem'])) ? (m['origem'] as TicketChannel) : 'api';
  const summary = typeof m['resumo_leo'] === 'string' ? (m['resumo_leo'] as string) : '';
  const conversation = Array.isArray(m['conversa_leo']) ? (m['conversa_leo'] as LeoMessage[]).filter((x) => x && typeof x.text === 'string') : [];
  const openedBy = typeof m['aberto_por'] === 'string' ? (m['aberto_por'] as string) : '';
  return { channel, summary, conversation, openedBy };
}
export type TicketStatus = (typeof ticketStatuses)[number];
export type TicketPriority = (typeof ticketPriorities)[number];

export const statusLabel: Record<TicketStatus, string> = {
  aberto: 'Aberto',
  em_andamento: 'Em andamento',
  aguardando_cliente: 'Aguardando cliente',
  resolvido: 'Resolvido',
  parcial: 'Parcialmente resolvido',
  reprovado: 'Reprovado',
  fechado: 'Fechado',
};
export const priorityLabel: Record<TicketPriority, string> = { baixa: 'Baixa', média: 'Média', alta: 'Alta', urgente: 'Urgente' };

/** Sistemas da IAX sugeridos ao criar uma chave (o identificador vai no campo "system" do chamado). */
export const knownSystems = [
  { system: 'findflow', name: 'FindFlow' },
  { system: 'pulse-doacoes', name: 'Pulse Doações' },
  { system: 'pulse-pep-clinic', name: 'Pulse PEP Clinic' },
  { system: 'pulse-eleitoral', name: 'Pulse Eleitoral' },
  { system: 'iax-guardian', name: 'IAX Guardian' },
] as const;

export type Ticket = {
  id: string;
  number: number;
  system: string;
  external_ref: string | null;
  title: string;
  description: string;
  category: string;
  priority: TicketPriority;
  status: TicketStatus;
  requester_name: string;
  requester_email: string;
  requester_phone: string;
  requester_company: string;
  metadata: Record<string, unknown>;
  assigned_to: string | null;
  first_response_at: string | null;
  resolved_at: string | null;
  created_at: string;
  updated_at: string;
};

export type TicketEvent = {
  id: string;
  sequence: number;
  ticket_id: string;
  kind: 'criado' | 'mensagem' | 'status' | 'atribuicao';
  author_type: 'sistema' | 'equipe';
  author_id: string | null;
  author_name: string;
  body: string;
  is_public: boolean;
  from_status: string | null;
  to_status: string | null;
  created_at: string;
};

export type ApiClient = {
  id: string;
  system: string;
  name: string;
  key_prefix: string;
  active: boolean;
  created_at: string;
  last_used_at: string | null;
};

const KEY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';

/** Gera uma chave de API forte (prefixo iax_live_ + 40 caracteres aleatórios). */
export function generateApiKey() {
  let body = '';
  const ceiling = Math.floor(256 / KEY_ALPHABET.length) * KEY_ALPHABET.length;
  while (body.length < 40) {
    const bytes = crypto.getRandomValues(new Uint8Array(64));
    for (const b of bytes) {
      if (b < ceiling && body.length < 40) body += KEY_ALPHABET[b % KEY_ALPHABET.length];
    }
  }
  return `iax_live_${body}`;
}

/** SHA-256 em hexadecimal (Web Crypto: funciona no navegador e no servidor). */
export async function sha256Hex(text: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export const keyPrefix = (key: string) => key.slice(0, 13);
