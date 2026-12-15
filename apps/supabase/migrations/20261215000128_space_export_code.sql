-- Codigo para "Baixar os dados" do espaco (15/12/2026, doc product/24 §8.3).
-- Proposito proprio: o codigo pedido para baixar nao vale para saque, estorno
-- nem para excluir o espaco, e nao faz esperar pelo codigo da exclusao.

alter table public.two_factor_email_codes drop constraint if exists two_factor_email_codes_purpose_check;
alter table public.two_factor_email_codes
  add constraint two_factor_email_codes_purpose_check
  check (purpose in ('login', 'enable', 'disable', 'recovery', 'email_change', 'money_out', 'space_export'));
