import type { FormPrefillKind } from "@/lib/form-prefill";

/**
 * "Cadastrar" direto da busca da Ajuda (doc technical/26 18.2, 20/12/2026):
 * "novo aluno Maria Souza" vira um cartao que abre o cadastro ja com o nome.
 * Entende verbo + tipo + nome; sem nome, nao ha atalho (a busca normal ja leva
 * ao artigo). So no modelo de turmas.
 */
export interface HelpQuickAction {
  kind: FormPrefillKind;
  /** Nome como vai para o campo. */
  name: string;
  /** Tela que abre o cadastro (`?new=1`). */
  route: string;
  /** Texto do botao: "Cadastrar aluno". */
  label: string;
}

const VERBS = ["cadastrar", "cadastra", "cadastro", "novo", "nova", "adicionar", "adiciona", "incluir", "inclui", "criar", "cria", "registrar"];

const TARGETS: { kind: FormPrefillKind; words: string[]; route: string; label: string }[] = [
  { kind: "student", words: ["aluno", "aluna", "alunos", "alunas", "estudante"], route: "/clients", label: "Cadastrar aluno" },
  { kind: "class", words: ["turma", "turmas"], route: "/classes", label: "Criar turma" },
  { kind: "event", words: ["evento", "eventos", "seminario", "aulao", "workshop"], route: "/events", label: "Criar evento" },
];

/** Ligacoes que sobram entre o tipo e o nome ("novo aluno chamado ..."). */
const FILLERS = new Set(["o", "a", "um", "uma", "de", "do", "da", "chamado", "chamada", "com", "nome", "-", ":"]);
/** Preposicoes do nome que ficam minusculas ("Ana da Silva"). */
const LOWER_PARTICLES = new Set(["da", "de", "do", "das", "dos", "e"]);

const plain = (word: string) => word.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export function quickActionFor(query: string): HelpQuickAction | null {
  const words = query.trim().split(/\s+/).filter(Boolean);
  if (words.length < 3 || words.length > 12) return null;
  let i = 0;
  if (!VERBS.includes(plain(words[i]))) return null;
  i++;
  while (i < words.length && FILLERS.has(plain(words[i]))) i++;
  const target = TARGETS.find((t) => i < words.length && t.words.includes(plain(words[i])));
  if (!target) return null;
  // "Seminário", "aulão" e "workshop" fazem parte do nome ("Seminário de Verão").
  const typeWord = words[i];
  const keepsType = target.kind === "event" && !plain(typeWord).startsWith("evento");
  i++;
  while (!keepsType && i < words.length && FILLERS.has(plain(words[i]))) i++;
  const rest = keepsType ? [typeWord, ...words.slice(i)] : words.slice(i);
  if (keepsType && rest.length < 2) return null;
  // Pergunta, nao nome ("novo aluno como faço?").
  if (rest.length === 0 || rest.some((w) => /[?]/.test(w)) || rest.some((w) => plain(w) === "como")) return null;
  const raw = rest.join(" ").replace(/^["'“]|["'”]$/g, "").trim();
  if (raw.length < 2 || !/[a-zà-ÿ]/i.test(raw)) return null;
  return { kind: target.kind, name: nameCase(raw), route: target.route, label: target.label };
}

/** Tudo minusculo vira nome proprio; quem digitou com maiuscula fica como esta. */
function nameCase(raw: string): string {
  if (raw !== raw.toLowerCase()) return raw.slice(0, 120);
  return raw
    .split(" ")
    .map((word, index) => (index > 0 && LOWER_PARTICLES.has(word) ? word : word.charAt(0).toUpperCase() + word.slice(1)))
    .join(" ")
    .slice(0, 120);
}
