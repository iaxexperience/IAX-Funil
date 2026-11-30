-- =====================================================================================
--  IAX Funil · Chats interligados (webhook de chamados)
--  Rode UMA vez no Supabase (SQL Editor → New query → cole tudo → Run). Pode rodar de novo.
--
--  support_webhooks            → para cada sistema (findflow, pulse…): a URL que recebe as
--                                respostas da equipe na hora, o segredo da assinatura e até
--                                qual evento já foi entregue (last_sequence).
--  support_webhook_deliveries  → histórico das entregas (guardado 30 dias), mostrado na tela.
--
--  Segurança: sem política para usuários. Só o servidor (chave de serviço) lê e grava;
--  o segredo nunca vai para o navegador depois de criado.
-- =====================================================================================

create table if not exists public.support_webhooks (
  system         text primary key,                         -- mesmo identificador de api_clients.system
  url            text not null default '',
  secret         text not null default '',
  active         boolean not null default true,
  last_sequence  bigint not null default 0,                -- último ticket_events.sequence entregue
  last_status    int,
  last_error     text not null default '',
  last_sent_at   timestamptz,
  updated_at     timestamptz not null default now(),
  updated_by     uuid references auth.users(id) on delete set null
);

create table if not exists public.support_webhook_deliveries (
  id             uuid primary key default gen_random_uuid(),
  created_at     timestamptz not null default now(),
  system         text not null,
  kind           text not null default 'chamado.atualizado',  -- chamado.atualizado | ping
  ticket_number  bigint,
  events         int not null default 0,
  status         int not null default 0,                       -- HTTP devolvido (0 = sem resposta)
  ok             boolean not null default false,
  error          text not null default '',
  ms             int not null default 0
);
create index if not exists support_webhook_deliveries_sys on public.support_webhook_deliveries (system, created_at desc);

alter table public.support_webhooks           enable row level security;
alter table public.support_webhook_deliveries enable row level security;
revoke all on public.support_webhooks, public.support_webhook_deliveries from anon, authenticated;
grant all on public.support_webhooks, public.support_webhook_deliveries to service_role;

-- Tempo real da tela Chamados (se ainda não rodou chamados-tempo-real.sql).
do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'tickets') then
    alter publication supabase_realtime add table public.tickets;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'ticket_events') then
    alter publication supabase_realtime add table public.ticket_events;
  end if;
end $$;

notify pgrst, 'reload schema';
