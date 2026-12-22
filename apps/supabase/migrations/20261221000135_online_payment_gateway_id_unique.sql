-- Um pagamento do parceiro pertence a um codigo so (revisao de seguranca de
-- 21/12/2026): sem isto, gravar o id de um pagamento de outro espaco fazia a
-- baixa do webhook e da rotina falhar (.maybeSingle() com duas linhas).
-- Conferido em producao antes: nenhum id repetido.
create unique index if not exists online_payments_gateway_payment_unique
  on public.online_payments (gateway_provider, gateway_payment_id)
  where gateway_payment_id is not null;
