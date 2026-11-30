-- =====================================================================================
--  IAX Funil · Aprovação do cliente e encerramento automático (24 h)
--  Rode UMA vez no Supabase (SQL Editor → New query → cole tudo → Run). Pode rodar de novo.
--
--  Regra:
--   • Equipe marca "Resolvido"  → o sistema de origem (FindFlow) pede aprovação ao cliente.
--   • Cliente aprova             → POST /chamados/{id}/avaliacao {aprovado:true}  → Fechado (chat trancado).
--   • Cliente não aprova         → POST /chamados/{id}/avaliacao {aprovado:false} → Em andamento.
--   • 24 h sem resposta          → esta rotina fecha sozinha (chat trancado) e avisa o sistema de origem.
-- =====================================================================================

create or replace function public.support_autoclose_resolved(_hours int default 24)
returns int language plpgsql security definer set search_path = '' as $$
declare
  t record;
  n int := 0;
begin
  for t in
    select id from public.tickets
     where status = 'resolvido' and resolved_at is not null and resolved_at < now() - make_interval(hours => _hours)
     for update skip locked
  loop
    insert into public.ticket_events (ticket_id, kind, author_type, author_name, body, is_public)
    values (t.id, 'mensagem', 'equipe', 'IAX Funil (automático)',
            'Chamado encerrado automaticamente: sem resposta do cliente em ' || _hours || ' horas após a solução.', true);
    update public.tickets
       set status = 'fechado',
           metadata = coalesce(metadata, '{}'::jsonb)
                      || jsonb_build_object('avaliacao', jsonb_build_object('resultado', 'sem_resposta', 'em', now()))
     where id = t.id;
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.support_autoclose_resolved(int) from public, anon, authenticated;
grant execute on function public.support_autoclose_resolved(int) to service_role;

-- Agenda a cada 15 minutos (pg_cron, disponível no Supabase gratuito).
create extension if not exists pg_cron;
do $$
begin
  if exists (select 1 from cron.job where jobname = 'iax-chamados-autoclose') then
    perform cron.unschedule('iax-chamados-autoclose');
  end if;
  perform cron.schedule('iax-chamados-autoclose', '*/15 * * * *', 'select public.support_autoclose_resolved(24)');
end $$;

notify pgrst, 'reload schema';
