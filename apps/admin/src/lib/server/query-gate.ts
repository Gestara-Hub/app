import type postgres from "postgres";

/**
 * Nunca duas consultas na mesma conexao ao mesmo tempo (15/12/2026).
 *
 * Com mais consultas do que conexoes livres, o postgres.js empilha (pipeline) a
 * proxima numa conexao ocupada. O pooler do Supabase em modo transacao entrega
 * esse par pela metade: o banco fica "active" esperando o cliente, e a tela
 * carrega ate o limite da funcao. Travou o painel duas vezes em Configurações.
 *
 * `max_pipeline: 0` nao serve: quebra `sql.begin()`. Aqui cada consulta espera
 * uma vaga antes de sair, e uma transacao ocupa a vaga dela ate o fim. `slots`
 * deve ser menor que o `max` do pool: a conexao so volta a ficar livre um
 * instante depois da resposta, e a folga cobre esse instante.
 */
export function gateQueries(base: postgres.Sql, slots: number): postgres.Sql {
  let running = 0;
  const waiting: (() => void)[] = [];
  const acquire = () =>
    new Promise<void>((resolve) => {
      if (running < slots) {
        running += 1;
        resolve();
      } else waiting.push(resolve);
    });
  const release = () => {
    const next = waiting.shift();
    if (next) next();
    else running -= 1;
  };

  return new Proxy(base, {
    apply(target, thisArg, args) {
      const result: unknown = Reflect.apply(target as never, thisArg, args);
      // Consulta tem `handler`, chamado so quando ela roda; trecho aninhado e `sql(lista)` passam direto.
      const query = result as { handler?: unknown; then?: PromiseLike<unknown>["then"] };
      if (typeof query?.handler !== "function" || typeof query.then !== "function") return result;
      const run = query.handler as (q: unknown) => unknown;
      query.handler = async (q: unknown) => {
        await acquire();
        query.then!(release, release);
        return run(q);
      };
      return result;
    },
    get(target, property, receiver) {
      if (property !== "begin") return Reflect.get(target, property, receiver);
      return async (...args: unknown[]) => {
        await acquire();
        try {
          return await (target.begin as (...a: unknown[]) => Promise<unknown>)(...args);
        } finally {
          release();
        }
      };
    },
  });
}
