-- =====================================================================================
--  IAX Funil · Níveis de acesso (Proprietário · Funil de vendas · Chamados e API)
--  Rode UMA vez no Supabase próprio (pcdtlgslyndwupqegqqv):
--    Supabase → SQL Editor → New query → cole tudo → Run.
--  Pré-requisitos: iax-funil-schema.sql e chamados.sql já aplicados.
--
--  Papéis no banco (tabela user_roles):
--    admin   = Proprietário      → acesso total + cadastro de usuários
--    sales   = Funil de vendas   → conversas, CRM, funil, agenda, integrações (já existia)
--    support = Chamados e API    → central de chamados e chaves da API (NOVO)
--
--  Pode rodar de novo sem problema (idempotente).
-- =====================================================================================

-- 1) Novo nível. (As regras abaixo comparam o papel como texto, para funcionar
--    na mesma execução em que o valor novo do enum é criado.)
alter type public.app_role add value if not exists 'support';

-- 2) Quem atende chamados: Proprietário ou Chamados e API.
create or replace function public.can_support(_user_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.user_roles
    where user_id = _user_id and role::text in ('admin', 'support')
  )
$$;
revoke all on function public.can_support(uuid) from public, anon;
grant execute on function public.can_support(uuid) to authenticated, service_role;

-- 3) Perfis: a equipe de chamados enxerga os nomes (para atribuir e ver quem respondeu).
drop policy if exists profiles_read on public.profiles;
create policy profiles_read on public.profiles for select to authenticated
  using (id = auth.uid() or public.has_role(auth.uid(), 'admin') or public.can_support(auth.uid()));

-- 4) Chaves da API: Proprietário e Chamados e API gerenciam.
drop policy if exists api_clients_admin on public.api_clients;
drop policy if exists api_clients_support on public.api_clients;
create policy api_clients_support on public.api_clients for all to authenticated
  using (public.can_support(auth.uid()))
  with check (public.can_support(auth.uid()));

-- 5) Chamados, histórico e notificações.
drop policy if exists tickets_read on public.tickets;
create policy tickets_read on public.tickets for select to authenticated
  using (public.can_support(auth.uid()) or assigned_to = auth.uid());

drop policy if exists tickets_update on public.tickets;
create policy tickets_update on public.tickets for update to authenticated
  using (public.can_support(auth.uid()) or assigned_to = auth.uid())
  with check (public.can_support(auth.uid()) or assigned_to = auth.uid());

drop policy if exists events_read on public.ticket_events;
create policy events_read on public.ticket_events for select to authenticated
  using (exists (select 1 from public.tickets t where t.id = ticket_id
                 and (public.can_support(auth.uid()) or t.assigned_to = auth.uid())));

drop policy if exists events_insert on public.ticket_events;
create policy events_insert on public.ticket_events for insert to authenticated
  with check (
    kind = 'mensagem' and author_type = 'equipe' and author_id = auth.uid()
    and char_length(body) between 1 and 10000
    and exists (select 1 from public.tickets t where t.id = ticket_id and t.status <> 'fechado'
                and (public.can_support(auth.uid()) or t.assigned_to = auth.uid()))
  );

drop policy if exists notifications_read on public.ticket_notifications;
create policy notifications_read on public.ticket_notifications for select to authenticated
  using (user_id = auth.uid() and exists (select 1 from public.tickets t where t.id = ticket_id
         and (public.can_support(auth.uid()) or t.assigned_to = auth.uid())));

-- 6) Gatilhos: a equipe de chamados também atribui responsáveis e recebe notificações.
create or replace function public.support_ticket_touch() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and not public.can_support(auth.uid())
     and new.assigned_to is distinct from old.assigned_to then
    raise exception 'Somente Proprietário ou Chamados e API atribuem chamados';
  end if;
  new.updated_at := now();
  if new.status is distinct from old.status then
    insert into public.ticket_events(ticket_id, kind, author_type, author_id, from_status, to_status)
    values (new.id, 'status', case when auth.uid() is null then 'sistema' else 'equipe' end, auth.uid(), old.status, new.status);
    new.resolved_at := case when new.status in ('resolvido', 'fechado') then now() else null end;
  end if;
  if new.assigned_to is distinct from old.assigned_to then
    insert into public.ticket_events(ticket_id, kind, author_type, author_id, body, is_public)
    values (new.id, 'atribuicao', 'equipe', auth.uid(), 'Responsável atualizado', false);
  end if;
  return new;
end $$;

create or replace function public.support_event_notify() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.ticket_notifications(user_id, ticket_id, event_id)
  select p.id, new.ticket_id, new.id
  from public.profiles p join public.tickets t on t.id = new.ticket_id
  where (public.can_support(p.id) or p.id = t.assigned_to) and p.id is distinct from new.author_id
  on conflict (user_id, event_id) do nothing;
  if new.kind = 'mensagem' and new.author_type = 'equipe' and new.is_public then
    update public.tickets set first_response_at = coalesce(first_response_at, now()), updated_at = now()
    where id = new.ticket_id;
  end if;
  return new;
end $$;

notify pgrst, 'reload schema';

-- Conferência: lista os usuários e o nível de cada um.
select u.email, p.name, r.role
from auth.users u
left join public.profiles p on p.id = u.id
left join public.user_roles r on r.user_id = u.id
order by r.role, u.email;
