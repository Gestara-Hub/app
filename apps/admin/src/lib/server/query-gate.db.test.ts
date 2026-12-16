import net from "node:net";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { gateQueries } from "./query-gate";

/**
 * Um intermediario entre o driver e o banco local conta quantas consultas cada
 * conexao tem em voo. Mais de uma trava o pooler do Supabase (query-gate.ts).
 */
let worst = 0;
let server: net.Server;
let url = "";

function watch(buffer: Buffer, onMessage: (type: string) => void): Buffer {
  let rest = buffer;
  while (rest.length >= 5) {
    const size = 1 + rest.readInt32BE(1);
    if (rest.length < size) break;
    onMessage(String.fromCharCode(rest[0]));
    rest = rest.subarray(size);
  }
  return rest;
}

beforeAll(async () => {
  const target = new URL(process.env.PLATFORM_DATABASE_URL ?? "");
  if (!["localhost", "127.0.0.1"].includes(target.hostname)) throw new Error("Só no banco local.");
  const database = { host: target.hostname, port: Number(target.port) };
  server = net.createServer((client) => {
    const db = net.connect(database);
    let inFlight = 0;
    let started = false;
    let sent: Buffer = Buffer.alloc(0);
    let received: Buffer = Buffer.alloc(0);
    client.on("data", (data: Buffer) => {
      db.write(data);
      sent = Buffer.concat([sent, data]);
      if (!started) {
        sent = sent.subarray(sent.readInt32BE(0));
        started = true;
      }
      sent = watch(sent, (type) => {
        if (type === "S" || type === "Q") worst = Math.max(worst, (inFlight += 1));
      });
    });
    db.on("data", (data: Buffer) => {
      client.write(data);
      received = watch(Buffer.concat([received, data]), (type) => {
        if (type === "Z" && inFlight > 0) inFlight -= 1;
      });
    });
    client.on("error", () => {}).on("close", () => db.destroy());
    db.on("error", () => {}).on("close", () => client.destroy());
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  target.hostname = "127.0.0.1";
  target.port = String((server.address() as net.AddressInfo).port);
  url = target.href;
});
afterAll(() => new Promise((resolve) => server.close(resolve)));

const open = (max: number) => postgres(url, { max, prepare: false, onnotice: () => {} });

describe("uma consulta por conexão", () => {
  it("sem a fila, o driver empilha (é o que travava o painel)", async () => {
    const sql = open(5);
    worst = 0;
    await Promise.all(Array.from({ length: 20 }, () => sql`select pg_sleep(0.02)`));
    expect(worst).toBeGreaterThan(1);
    await sql.end();
  });

  it("com a fila, nunca empilha: consultas, trechos aninhados, erro e transações juntos", async () => {
    const base = open(10);
    const sql = gateQueries(base, 6);
    worst = 0;
    const queries = Array.from({ length: 60 }, (_, i) => sql<{ i: number }[]>`select ${i}::int as i, pg_sleep(0.005) where ${sql`1 = 1`}`);
    const failed = sql`select 1 / 0`.then(() => "ok", () => "erro");
    const transactions = Array.from({ length: 12 }, (_, i) =>
      sql.begin(async (tx) => {
        await tx`select pg_sleep(0.005)`;
        const [row] = await tx<{ i: number }[]>`select ${i}::int as i`;
        return row.i;
      }),
    );
    const broken = sql.begin(async (tx) => tx`select 1 / 0`).then(() => "ok", () => "erro");
    expect((await Promise.all(queries)).map((rows) => rows[0].i)).toEqual(Array.from({ length: 60 }, (_, i) => i));
    expect(await Promise.all(transactions)).toEqual(Array.from({ length: 12 }, (_, i) => i));
    expect([await failed, await broken]).toEqual(["erro", "erro"]);
    // As vagas voltaram depois dos erros.
    expect(await sql`select ${sql.json({ a: 1 })}::jsonb as v`).toEqual([{ v: { a: 1 } }]);
    expect(worst).toBe(1);
    await base.end();
  });
});
