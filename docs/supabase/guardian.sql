-- =====================================================================================
--  IAX Funil · Conexão com o IAX Guardian
--  Rode UMA vez no Supabase próprio (pcdtlgslyndwupqegqqv):
--    Supabase → SQL Editor → New query → cole tudo → Run.
--
--  guardian_settings     → configuração feita na tela IAX Guardian (URL, chave, ativo, modo).
--  guardian_login_flags  → logins que o Guardian teria bloqueado / bloqueou (guardados 90 dias).
--
--  Segurança: as duas tabelas NÃO têm política de acesso para usuários. Só o servidor
--  (chave de serviço) lê e grava. A chave do Guardian nunca vai para o navegador.
--  Pode rodar de novo sem problema (idempotente).
-- =====================================================================================

create table if not exists public.guardian_settings (
  id              int primary key default 1 check (id = 1),     -- uma única linha
  base_url        text not null default 'https://iaxguardian.com.br',
  api_key         text not null default '',
  company_id      text not null default 'iax-funil',
  events_enabled  boolean not null default true,
  enforce         boolean not null default false,               -- true = bloqueia de verdade
  updated_at      timestamptz not null default now(),
  updated_by      uuid references auth.users(id) on delete set null
);

create table if not exists public.guardian_login_flags (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  email       text not null default '',
  ip          text not null default '',
  blocked     boolean not null default false,                   -- false = só "teria bloqueado"
  reason      text not null default ''
);
create index if not exists guardian_login_flags_created on public.guardian_login_flags (created_at desc);

alter table public.guardian_settings    enable row level security;
alter table public.guardian_login_flags enable row level security;

revoke all on public.guardian_settings, public.guardian_login_flags from anon, authenticated;
grant all on public.guardian_settings, public.guardian_login_flags to service_role;

insert into public.guardian_settings (id) values (1) on conflict (id) do nothing;

notify pgrst, 'reload schema';
