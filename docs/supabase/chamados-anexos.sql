-- =====================================================================================
--  IAX Funil · Anexos dos chamados (imagens e arquivos)
--  Rode UMA vez no Supabase (SQL Editor → New query → cole tudo → Run). Pode rodar de novo.
--
--  • Bucket privado "chamados-anexos" no Supabase Storage (até 10 MB por arquivo).
--  • Tabela ticket_attachments: um registro por arquivo, ligado ao chamado e à mensagem.
--  • Quem vê o chamado vê os anexos (mesma regra do chamado). Os arquivos só são entregues
--    por links assinados e temporários gerados pelo servidor; o bucket não é público.
-- =====================================================================================

insert into storage.buckets (id, name, public, file_size_limit)
values ('chamados-anexos', 'chamados-anexos', false, 10485760)
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit;

create table if not exists public.ticket_attachments (
  id            uuid primary key default gen_random_uuid(),
  ticket_id     uuid not null references public.tickets(id) on delete cascade,
  event_id      uuid references public.ticket_events(id) on delete set null,  -- mensagem a que pertence
  name          text not null,
  content_type  text not null default 'application/octet-stream',
  size_bytes    bigint not null default 0,
  storage_path  text not null unique,
  uploaded_by   text not null default 'sistema',                            -- sistema | equipe
  created_at    timestamptz not null default now()
);
create index if not exists ticket_attachments_ticket on public.ticket_attachments (ticket_id, created_at);

alter table public.ticket_attachments enable row level security;
drop policy if exists attachments_read on public.ticket_attachments;
-- O EXISTS respeita as regras de acesso de tickets: só vê o anexo quem vê o chamado.
create policy attachments_read on public.ticket_attachments
  for select to authenticated using (exists (select 1 from public.tickets t where t.id = ticket_id));
revoke all on public.ticket_attachments from anon;
grant select on public.ticket_attachments to authenticated;
grant all on public.ticket_attachments to service_role;

-- Tempo real: a tela Chamados mostra o anexo assim que ele chega.
do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'ticket_attachments') then
    alter publication supabase_realtime add table public.ticket_attachments;
  end if;
end $$;

notify pgrst, 'reload schema';
