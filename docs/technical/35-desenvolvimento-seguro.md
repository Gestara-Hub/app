# Desenvolvimento seguro

Data: 28/12/2026 · Status: Proposta (reúne regras que já valiam em outros docs; falta o dono aprovar) · Código: `apps/web`, `apps/admin`, `apps/supabase/migrations`, `.github/workflows/ci.yml` · Testes: conferências do CI

Regras que toda mudança segue, desde o desenho. Valem para pessoas e para agentes de IA.

## 1. Ao desenhar

- Perguntar antes de codar: quem pode ver, quem pode mudar, que dado pessoal entra, o que acontece se alguém chamar o servidor direto, sem usar a tela.
- Guardar só o dado necessário, com prazo para apagar.
- Mudança em dinheiro, login, permissão ou dado pessoal: escrever os riscos no doc da área antes de começar.

## 2. Ao programar

| Tema | Regra |
| --- | --- |
| Permissão | O servidor confere sessão, permissão e espaço em toda ação e rota. Esconder o botão não é proteção. |
| Separação dos espaços | Toda tabela nova nasce com RLS e teste de acesso (technical/08). `organizationId` e `unitId` vêm do servidor, nunca da tela. |
| Entrada | Validar tipo, tamanho e formato no servidor. Lista fechada de campos que a tela pode gravar. |
| Dinheiro | Valor, taxa e situação de pagamento vêm do servidor ou do Asaas, nunca do navegador. Repetir a mesma chamada não pode cobrar duas vezes. |
| Chaves e senhas | Só em variável de ambiente ou no cofre. Nunca no código, no navegador, em log ou em conversa. |
| Páginas públicas | Dado pessoal mascarado; não gravar em cadastro (product/24 §6). |
| Arquivos | Conferir o conteúdo, regravar imagens e recusar PDF com conteúdo ativo (technical/21). |
| Avisos de fora (webhooks) | Conferir a assinatura ou o token antes de usar. |
| Erros | Mensagem simples com código para a pessoa; detalhe mascarado no registro (technical/21). |
| Dependências | Versão travada no `pnpm-lock.yaml`. Não usar pacote sem necessidade ou sem manutenção. |

## 3. Antes de publicar

1. Tipos, lint e testes passando no CI. **Não publicar com teste falhando.** Falha antiga ou sem relação precisa ser explicada no PR e corrigida em seguida.
2. Revisar o diff com foco em segurança, por outra pessoa ou ferramenta automática. Registrar no PR.
3. Migração nova: conferir RLS e permissões.
4. Conferir que nenhum segredo entrou no commit.

## 4. Depois de publicar

- Conferir `/api/health` e o registro de erros.
- Falha de segurança encontrada: registrar com gravidade, responsável e prazo.
