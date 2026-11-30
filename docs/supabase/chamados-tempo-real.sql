-- =====================================================================================
--  IAX Funil · Chamados em tempo real
--  Rode UMA vez no Supabase (SQL Editor → New query → cole tudo → Run).
--  Faz a tela Chamados atualizar na hora em que um chamado ou mensagem chega.
--  As regras de acesso (RLS) continuam valendo: cada usuário só recebe o que já pode ver.
--  Pode rodar de novo sem problema.
-- =====================================================================================
do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'tickets') then
    alter publication supabase_realtime add table public.tickets;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'ticket_events') then
    alter publication supabase_realtime add table public.ticket_events;
  end if;
end $$;
