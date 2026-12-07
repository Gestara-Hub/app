-- =============================================================================
-- Migration: 20261207000115_charge_transaction_code.sql
-- Description: Codigo da transacao no pagamento manual (07/12/2026, doc
--   product/15). NSU ou autorizacao da maquininha do espaco, ou o ID do Pix,
--   para achar o pagamento no extrato da maquininha ou do banco. Opcional.
-- =============================================================================

alter table public.charges add column if not exists transaction_code text;

alter table public.charges drop constraint if exists charges_transaction_code_length;
alter table public.charges
  add constraint charges_transaction_code_length
  check (transaction_code is null or char_length(transaction_code) between 1 and 60);

-- Aviso de codigo repetido ao registrar: busca pelo codigo dentro do espaco.
create index if not exists charges_org_transaction_code_idx
  on public.charges (organization_id, transaction_code)
  where transaction_code is not null;
