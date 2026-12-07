import { SWITCH_OFF_MESSAGE, platformSwitchOn } from "../server/platformSwitches";

/**
 * Novas contas de recebimento (07/12/2026): pausadas no painel admin ate o BaaS
 * do Asaas sair. Quem ja tem conta nao muda nada. Sem conseguir ler, fica
 * pausado: abrir conta custa R$ 12,90 a conta principal.
 */
export function newSubaccountsEnabled(): Promise<boolean> {
  return platformSwitchOn("online_payments.new_accounts_enabled");
}

export const NEW_ACCOUNTS_PAUSED_MESSAGE = SWITCH_OFF_MESSAGE.newAccounts;
