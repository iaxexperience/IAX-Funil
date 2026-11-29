import { Bell, CheckCheck, Ticket } from 'lucide-react';
import { Link } from '@tanstack/react-router';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useTicketNotices } from './data';
import { useSales } from '@/features/sales/data';

export function TicketNotificationBell() {
  const { items, unread, markRead, error } = useTicketNotices();
  const { user } = useSales();
  return <Popover>
    <PopoverTrigger asChild><Button variant="ghost" size="icon" className="shell-icon" aria-label={`Notificações de chamados${unread ? `: ${unread} não lidas` : ''}`} title="Notificações de chamados"><Bell />{unread > 0 && <span className="shell-count">{unread > 99 ? '99+' : unread}</span>}</Button></PopoverTrigger>
    <PopoverContent align="end" className="w-[min(380px,calc(100vw-24px))] p-0">
      <div className="flex items-center justify-between border-b border-border p-4"><strong>Notificações</strong><Button variant="ghost" size="icon" title="Marcar todas como lidas" aria-label="Marcar todas como lidas" disabled={!unread} onClick={() => void markRead()}><CheckCheck /></Button></div>
      <div className="max-h-80 overflow-y-auto">
        {!user ? <p className="p-5 text-sm text-muted-foreground">Entre para receber notificações de chamados.</p> : error ? <p className="p-5 text-sm text-destructive">Não foi possível atualizar as notificações.</p> : !items.length ? <div className="p-7 text-center text-muted-foreground"><CheckCheck className="mx-auto mb-2" /><p>Nenhuma notificação pendente</p></div> : items.map(n => <Link key={n.id} to="/chamados" search={{ ticket: n.ticket_id }} onClick={() => void markRead(n.ticket_id)} className="flex gap-3 border-b border-border p-4 hover:bg-accent"><Ticket className="mt-1 h-4 w-4 shrink-0 text-primary" /><div className="min-w-0"><strong className="block text-sm">#{n.tickets.number} · {n.ticket_events.kind === 'criado' ? 'Novo chamado' : 'Atualização'}</strong><p className="truncate text-sm text-muted-foreground">{n.tickets.title}</p><small className="text-muted-foreground">{new Date(n.created_at).toLocaleString('pt-BR')}</small></div></Link>)}
      </div>
      <Button variant="ghost" asChild className="w-full rounded-none border-t border-border"><Link to="/chamados" search={{}}>Ver chamados</Link></Button>
    </PopoverContent>
  </Popover>;
}
