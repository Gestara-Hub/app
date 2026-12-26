-- Mensagem que saiu sozinha (rotina de hora em hora: cobranca, parabens, falta,
-- pacote acabando e evento amanha), para o cartao "O Pro trabalhou por voce"
-- do Inicio (doc product/25, 26/12/2026). As anteriores ficam como nao
-- automaticas: o cartao conta a partir da publicacao.
alter table public.message_logs
  add column if not exists automatic boolean not null default false;

comment on column public.message_logs.automatic is
  'Enviada pela rotina automatica (true) ou pela equipe (false).';
