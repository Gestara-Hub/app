import { afterEach, expect } from "vitest";
import { store } from "@/mocks/store";
import { ONLINE_EDITABLE_KEYS } from "@/services/onlinePayments/onlineSettingsKeys";
import { WORLD_SCHEMA } from "@/services/world/schema.generated";
import { canonical, fromRow, SERVER_WRITTEN, toRow, WORLD_COLLECTIONS, type Row } from "@/services/world/tables";

/**
 * Ida e volta pelo banco (doc 15, fatia 5): ao fim de cada teste de regra, todo
 * registro do espaco precisa sobreviver a `toRow` -> `fromRow` sem perder
 * campo. Os testes de regra rodam em memoria (o mesmo codigo que o servidor
 * roda), e esta conferencia garante que o banco guarda tudo o que eles criam.
 */

/**
 * Em `settings.onlinePayments` a porta geral so grava as escolhas da tela
 * (onlineSettingsKeys.ts); conta, tarifas e encerramento sao gravados pelas
 * actions do servidor. A ida e volta compara so o que passa pela porta.
 */
function withoutServerOnlineKeys(value: unknown): unknown {
  const settings = value as { onlinePayments?: Record<string, unknown> } | undefined;
  if (!settings?.onlinePayments) return value;
  const editable = Object.entries(settings.onlinePayments).filter(([key]) => ONLINE_EDITABLE_KEYS.includes(key));
  return { ...settings, onlinePayments: editable.length > 0 ? Object.fromEntries(editable) : undefined };
}

function sameValue(table: string, key: string, a: unknown, b: unknown): boolean {
  if (table === "organizations" && key === "settings") {
    a = withoutServerOnlineKeys(a);
    b = withoutServerOnlineKeys(b);
  }
  if (canonical(a) === canonical(b)) return true;
  // Data e hora: o banco devolve em ISO UTC; vale o mesmo instante.
  const column = key.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
  if (WORLD_SCHEMA[table]?.columns[column]?.type === "timestamptz" && typeof a === "string" && typeof b === "string") {
    return Date.parse(a) === Date.parse(b);
  }
  return false;
}

afterEach(() => {
  let world: Record<string, unknown>;
  try {
    world = store as unknown as Record<string, unknown>;
    void world.organization;
  } catch {
    return;
  }
  const problems: string[] = [];
  for (const { key, table, kind } of WORLD_COLLECTIONS) {
    const value = world[key];
    const objects = (kind === "single" ? (value ? [value] : []) : ((value as Row[] | undefined) ?? [])) as Row[];
    for (const object of objects) {
      const row = toRow(table, object, { organizationId: "org", unitId: "unit" });
      // Linha ja existente (edicao): nenhuma coluna obrigatoria vai nula.
      const edited = toRow(table, object, { organizationId: "org", unitId: "unit", loaded: row });
      for (const [column, meta] of Object.entries(WORLD_SCHEMA[table].columns)) {
        if (!meta.nullable && column in edited && edited[column] === null) {
          problems.push(`${table}.${column}: null em coluna obrigatoria`);
        }
      }
      const back = fromRow(table, row);
      for (const [field, original] of Object.entries(object)) {
        if (original === undefined) continue;
        // Plano pago: gravado so pelas actions de assinatura, nunca pelo espaco (achado 66).
        const column = field.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
        if (SERVER_WRITTEN[table]?.includes(column)) continue;
        if (!sameValue(table, field, original, back[field])) {
          problems.push(`${table}.${field}: ${canonical(original).slice(0, 80)} -> ${canonical(back[field]).slice(0, 80)}`);
        }
      }
    }
  }
  expect([...new Set(problems)], "campos que o banco nao guarda").toEqual([]);
});
