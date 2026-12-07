-- =============================================================================
-- Migration: 20261207000112_withdrawal_validation.sql
-- Description: (1) Saidas de dinheiro pedidas pelo app (saque e estorno), para o
--   webhook de validacao de saque do Asaas aprovar so o que o GestaraHub pediu
--   (doc technical/25 §9, "Verificação do saque"; resposta do gerente de contas
--   de 07/12/2026: o webhook sozinho dispensa o codigo por SMS).
--   (2) Interruptor da plataforma para novas contas de recebimento (pausar a
--   abertura de subcontas ate o BaaS do Asaas sair).
-- =============================================================================

-- (1) Cada saida e gravada ANTES de chamar o Asaas; o id do Asaas entra depois.
CREATE TABLE IF NOT EXISTS public.gateway_outflows (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id text NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  -- 'transfer': saque Pix da subconta; 'refund': estorno de um pagamento.
  kind text NOT NULL CHECK (kind IN ('transfer', 'refund')),
  amount_cents integer NOT NULL CHECK (amount_cents > 0),
  -- Saque: a chave Pix de destino. Estorno: o pagamento estornado no Asaas.
  pix_key text,
  gateway_payment_id text,
  -- Id da operacao no Asaas (transferencia ou estorno Pix), quando conhecido.
  gateway_operation_id text,
  status text NOT NULL DEFAULT 'requested' CHECK (status IN ('requested', 'approved', 'refused', 'failed')),
  refuse_reason text,
  requested_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  decided_at timestamptz
);

CREATE UNIQUE INDEX IF NOT EXISTS gateway_outflows_operation_idx
  ON public.gateway_outflows (gateway_operation_id) WHERE gateway_operation_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS gateway_outflows_pending_idx
  ON public.gateway_outflows (kind, amount_cents, created_at) WHERE gateway_operation_id IS NULL;
CREATE INDEX IF NOT EXISTS gateway_outflows_payment_idx
  ON public.gateway_outflows (gateway_payment_id) WHERE gateway_payment_id IS NOT NULL;

-- So o servidor (chave de servico) le e grava.
ALTER TABLE public.gateway_outflows ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.gateway_outflows FROM anon, authenticated;

-- (2) Interruptor: ligado por padrao; o dono da plataforma pausa no painel.
INSERT INTO platform.settings (key, value) VALUES
  ('online_payments.new_accounts_enabled', 'true'::jsonb)
ON CONFLICT (key) DO NOTHING;
-- O app le pelo `public.platform_switches()` (migracao 113).
