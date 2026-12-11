import { instagramHandleOf, platformTextDef } from "@gestarahub/contracts";
/**
 * Dados publicos do site (landing, paginas legais e metadados). A URL vem do
 * ambiente em producao; sem ela, o dev local. O e-mail de contato aparece nas
 * paginas legais, no rodape e e o "responda este e-mail" das boas-vindas.
 */
export const SITE_NAME = "GestaraHub";
export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3200";
export const SITE_TAGLINE = "Gestão simples para quem ensina";
export const SITE_SEO_TITLE = "Sistema de Gestão de Turmas, Alunos e Mensalidades";
export const SITE_DESCRIPTION =
  "Sistema de gestão de turmas, controle de alunos, chamada no celular e mensalidades com Pix de baixa automática. Para academias de luta, pilates, dança, música, idiomas e cursos livres. Plano grátis, sem cartão.";
export const SITE_KEYWORDS = [
  "sistema de gestão de turmas",
  "sistema para controle de alunos e mensalidades",
  "sistema de gestão escolar",
  "controle de presença no celular",
  "gestão de aulas em grupo e particulares",
  "sistema para academia de lutas",
  "sistema para studio de pilates",
  "sistema para escola de dança",
  "sistema para escola de música",
  "sistema para cursos livres",
];
export const GOOGLE_SITE_VERIFICATION = process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION;
/**
 * Padroes do contato (10/12/2026): o valor em uso vem do painel admin
 * (Configuracoes > Textos, `platformTexts()`); estes valem sem ele.
 */
export const SUPPORT_EMAIL = platformTextDef("contact.support_email").defaultValue;

/**
 * Empresa titular do produto (identificacao exigida pelo Decreto 7.962/2013 e
 * pela LGPD; doc product/27). Aparece nos Termos, na Privacidade, no contrato
 * de ativacao, nos rodapes da landing, das paginas publicas e dos e-mails.
 */
export const COMPANY_NAME = "MHMJ Desenvolvimento e Consultoria em Informática Ltda.";
export const COMPANY_CNPJ = "45.160.928/0001-71";
export const COMPANY_ADDRESS = "Rua Bela Cintra, 746, Conjunto 142, Consolação, São Paulo/SP, CEP 01415-902";
/** Foro de eleicao dos Termos: a comarca da sede. */
export const LEGAL_FORUM = "Comarca de São Paulo, Estado de São Paulo";

/** Instagram do produto (novidades): padrao; o valor em uso vem do painel admin. */
export const INSTAGRAM_URL = platformTextDef("contact.instagram_url").defaultValue;
export const INSTAGRAM_HANDLE = instagramHandleOf(INSTAGRAM_URL);

/** Data da versao atual dos Termos de uso e da Politica de privacidade. */
export const LEGAL_UPDATED_AT = "04/12/2026";

/**
 * Razao social do Asaas, quem presta os servicos financeiros da conta de
 * recebimento (homologacao BaaS, 04/12/2026; clausula modelo do playbook).
 */
export const ASAAS_LEGAL_NAME = "Asaas Gestão Financeira Instituição de Pagamento S.A.";
