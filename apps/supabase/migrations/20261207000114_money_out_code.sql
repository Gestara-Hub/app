-- =============================================================================
-- Migration: 20261207000114_money_out_code.sql
-- Description: Codigo por e-mail para confirmar saque e estorno (07/12/2026,
--   doc technical/25 §9, camada 1 "Segundo fator do GestaraHub"). Novo
--   proposito 'money_out' nos codigos da verificacao em duas etapas.
-- =============================================================================

alter table public.two_factor_email_codes drop constraint if exists two_factor_email_codes_purpose_check;
alter table public.two_factor_email_codes
  add constraint two_factor_email_codes_purpose_check
  check (purpose in ('login', 'enable', 'disable', 'recovery', 'email_change', 'money_out'));
