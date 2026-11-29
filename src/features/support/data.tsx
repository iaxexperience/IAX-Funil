import { createContext, useContext, useEffect, useRef, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { useSales } from '@/features/sales/data';
import type { Database } from '@/integrations/supabase/types';

type NotificationRow = Database['public']['Tables']['ticket_notifications']['Row'] & {
  tickets: { number: number; title: string }; ticket_events: { kind: string; body: string };
};
type NoticeContext = { items: NotificationRow[]; unread: number; error: boolean; markRead: (ticketId?: string) => Promise<void> };
const Context = createContext<NoticeContext | null>(null);
export function useTicketNotices() { const value = useContext(Context); if (!value) throw new Error('Notificações indisponíveis'); return value; }
export function TicketNotificationsProvider({ children }: { children: ReactNode }) {
  const { user } = useSales();
  const queryClient = useQueryClient();
  const previous = useRef<Set<string> | null>(null);
  useEffect(() => { previous.current = null; }, [user?.id]);
  const query = useQuery({
    queryKey: ['support-notifications', user?.id], enabled: Boolean(user), refetchInterval: 10_000,
    queryFn: async () => {
      const result = await supabase.from('ticket_notifications').select('*,tickets!inner(number,title),ticket_events!inner(kind,body)', { count: 'exact' }).is('read_at', null).order('created_at', { ascending: false }).limit(100);
      if (result.error) throw result.error;
      return { items: result.data as NotificationRow[], unread: result.count ?? 0 };
    },
  });
  useEffect(() => {
    if (!query.data) return;
    const fresh = query.data.items.filter(n => previous.current && !previous.current.has(n.id));
    if (fresh.length) {
      toast.info(fresh.length === 1 ? `Nova atualização no chamado #${fresh[0]?.tickets.number}` : `${fresh.length} novas atualizações de chamados`);
      void queryClient.invalidateQueries({ queryKey: ['support-tickets'] });
      void queryClient.invalidateQueries({ queryKey: ['support-events'] });
    }
    previous.current = new Set(query.data.items.map(n => n.id));
  }, [query.data, queryClient]);
  async function markRead(ticketId?: string) {
    if (!user) return;
    let update = supabase.from('ticket_notifications').update({ read_at: new Date().toISOString() }).eq('user_id', user.id).is('read_at', null);
    if (ticketId) update = update.eq('ticket_id', ticketId);
    const result = await update;
    if (result.error) { toast.error('Não foi possível marcar como lida.'); return; }
    await queryClient.invalidateQueries({ queryKey: ['support-notifications', user.id] });
  }
  return <Context.Provider value={{ items: query.data?.items ?? [], unread: query.data?.unread ?? 0, error: query.isError, markRead }}>{children}</Context.Provider>;
}
