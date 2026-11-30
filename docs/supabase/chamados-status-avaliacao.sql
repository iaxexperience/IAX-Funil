-- =====================================================================================
--  IAX Funil · Status da avaliação do cliente
--  Rode UMA vez no Supabase (SQL Editor → New query → cole tudo → Run). Pode rodar de novo.
--
--  Novos status do chamado:
--    parcial    → "Parcialmente resolvido" (cliente aprovou em partes; reaberto, alerta ao suporte)
--    reprovado  → "Reprovado"              (cliente rejeitou a solução; reaberto, alerta ao suporte)
-- =====================================================================================

alter table public.tickets drop constraint if exists tickets_status_check;
alter table public.tickets add constraint tickets_status_check
  check (status in ('aberto', 'em_andamento', 'aguardando_cliente', 'resolvido', 'parcial', 'reprovado', 'fechado'));

notify pgrst, 'reload schema';
