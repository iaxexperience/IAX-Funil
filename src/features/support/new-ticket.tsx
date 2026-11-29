import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Bot, Loader2, PenLine, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { useSales } from '@/features/sales/data';
import { createManualTicket, listTicketSystems } from './manual-ticket';
import { channelLabel, knownSystems, priorityLabel, ticketOrigin, ticketPriorities, type Ticket, type TicketPriority } from './model';

/** Formulário para a equipe IAX abrir um chamado manualmente (cliente ligou, mandou e-mail, WhatsApp…). */
export function NewTicketDialog({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (created: { id: string; number: number } | Ticket) => void }) {
  const { demo, profiles, user } = useSales();
  const systems = useQuery({ queryKey: ['support-systems'], enabled: open && !demo, queryFn: () => listTicketSystems(), staleTime: 60_000 });
  const options = demo ? knownSystems.map((k) => ({ system: k.system, name: k.name })) : (systems.data ?? []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(form: HTMLFormElement) {
    setError('');
    const fd = new FormData(form);
    const value = (k: string) => String(fd.get(k) ?? '').trim();
    const system = value('system');
    const title = value('title');
    if (!system) return setError('Escolha o sistema.');
    if (title.length < 3) return setError('O título precisa de pelo menos 3 caracteres.');
    const ticket = {
      title,
      description: value('description'),
      category: value('category') || 'Suporte',
      priority: (value('priority') || 'média') as TicketPriority,
      requester: { name: value('name'), email: value('email'), phone: value('phone'), company: value('company') },
      channel: 'manual' as const,
    };
    if (ticket.requester.email && !/^\S+@\S+\.\S+$/.test(ticket.requester.email)) return setError('E-mail do solicitante inválido.');

    if (demo) {
      const now = new Date().toISOString();
      onCreated({
        id: `demo-ticket-${Date.now()}`, number: 1013 + Math.floor(Math.random() * 50), system, external_ref: null, title: ticket.title, description: ticket.description, category: ticket.category,
        priority: ticket.priority, status: 'aberto', requester_name: ticket.requester.name, requester_email: ticket.requester.email, requester_phone: ticket.requester.phone,
        requester_company: ticket.requester.company, metadata: { origem: 'manual', aberto_por: profiles.find((p) => p.id === user?.id)?.name ?? 'Camila Andrade' },
        assigned_to: null, first_response_at: null, resolved_at: null, created_at: now, updated_at: now,
      });
      toast('Chamado criado na demonstração. Entre para salvar de verdade.');
      onClose();
      return;
    }

    setBusy(true);
    try {
      const res = await createManualTicket({ data: { system, ticket } });
      if (!res.ok) return setError(res.error);
      toast.success(`Chamado #${res.number} aberto.`);
      onCreated(res);
      onClose();
    } catch {
      setError('Não foi possível abrir o chamado. Verifique sua sessão e tente de novo.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) onClose(); }}>
      <DialogContent className="ch-triage max-h-[90dvh] overflow-y-auto sm:max-w-[620px]">
        <DialogTitle className="flex items-center gap-2"><PenLine size={18} className="text-primary" />Novo chamado manual</DialogTitle>
        <DialogDescription>Use quando o cliente pedir suporte por telefone, e-mail ou WhatsApp. O chamado entra na fila como origem “Manual”.</DialogDescription>
        <form className="ch-new-form" onSubmit={(e) => { e.preventDefault(); void submit(e.currentTarget); }}>
          <label className="field"><span>Sistema</span>
            <select name="system" required defaultValue="">
              <option value="" disabled>{systems.isLoading ? 'Carregando…' : 'Escolha o sistema'}</option>
              {options.map((o) => <option key={o.system} value={o.system}>{o.name}</option>)}
            </select>
          </label>
          {!demo && systems.data && !systems.data.length && <p className="ch-triage-error">Nenhum sistema autorizado ainda. Cadastre em API de chamados → Sistemas e chaves.</p>}
          <label className="field"><span>Prioridade</span>
            <select name="priority" defaultValue="média">
              {ticketPriorities.map((p) => <option key={p} value={p}>{priorityLabel[p]}</option>)}
            </select>
          </label>
          <label className="field full"><span>Título</span><input name="title" required minLength={3} maxLength={200} placeholder="Ex.: Recibos saindo sem CNPJ" /></label>
          <label className="field full"><span>Descrição</span><textarea name="description" rows={4} maxLength={10000} placeholder="O que aconteceu, desde quando, quem é afetado, mensagens de erro…" /></label>
          <label className="field"><span>Categoria</span><input name="category" maxLength={60} placeholder="Suporte" /></label>
          <label className="field"><span>Solicitante</span><input name="name" maxLength={120} placeholder="Nome" /></label>
          <label className="field"><span>Empresa</span><input name="company" maxLength={160} /></label>
          <label className="field"><span>E-mail</span><input name="email" type="email" maxLength={160} /></label>
          <label className="field"><span>Telefone / WhatsApp</span><input name="phone" maxLength={40} /></label>
          {error && <p className="ch-triage-error full">{error}</p>}
          <div className="full ch-new-actions">
            <Button type="button" variant="outline" onClick={onClose}>Cancelar</Button>
            <Button type="submit" disabled={busy}>{busy ? <Loader2 className="animate-spin" size={15} /> : <Plus size={15} />}{busy ? 'Abrindo…' : 'Abrir chamado'}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Selo de origem do chamado na lista. */
export function ChannelBadge({ metadata }: { metadata: Record<string, unknown> }) {
  const { channel } = ticketOrigin(metadata);
  return (
    <span className={`ch-channel ${channel}`}>
      {channel === 'leo' ? <Bot size={11} /> : channel === 'manual' ? <PenLine size={11} /> : null}
      {channelLabel[channel]}
    </span>
  );
}

/** Resumo e conversa do Leo antes da abertura do chamado (só a equipe vê). */
export function LeoContext({ metadata }: { metadata: Record<string, unknown> }) {
  const { channel, summary, conversation, openedBy } = ticketOrigin(metadata);
  if (channel === 'manual' && openedBy) return <p className="ch-origin-note"><PenLine size={13} />Aberto manualmente por <b>{openedBy}</b></p>;
  if (channel !== 'leo' && !summary && !conversation.length) return null;
  return (
    <details className="ch-leo" open={conversation.length <= 6}>
      <summary><Bot size={15} />Atendimento do Leo antes do chamado{conversation.length ? ` · ${conversation.length} mensagens` : ''}</summary>
      {summary && <p className="ch-leo-summary"><b>Resumo do Leo:</b> {summary}</p>}
      {conversation.length > 0 && (
        <ol className="ch-leo-chat">
          {conversation.map((m, i) => (
            <li key={i} className={m.role}>
              <b>{m.role === 'leo' ? 'Leo' : 'Cliente'}</b>
              <span>{m.text}</span>
            </li>
          ))}
        </ol>
      )}
    </details>
  );
}
