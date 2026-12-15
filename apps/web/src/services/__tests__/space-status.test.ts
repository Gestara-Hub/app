import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { onlyActiveSpaces, spaceOpenForPublic } from "../server/spaceStatus";

/** Banco de mentira: so a tabela organizations, com id e status. */
function fakeAdmin(orgs: { id: string; status: string }[]): SupabaseClient {
  const query = (rows: { id: string; status: string }[]) => {
    const api = {
      in: (_col: string, ids: string[]) => query(rows.filter((r) => ids.includes(r.id))),
      eq: (col: "id" | "status", value: string) => query(rows.filter((r) => r[col] === value)),
      maybeSingle: async () => ({ data: rows[0] ?? null, error: null }),
      then: (resolve: (v: { data: typeof rows; error: null }) => unknown) => resolve({ data: rows, error: null }),
    };
    return api;
  };
  return { from: () => ({ select: () => query(orgs) }) } as unknown as SupabaseClient;
}

const ORGS = [
  { id: "a", status: "active" },
  { id: "b", status: "inactive" },
  { id: "c", status: "deletion_scheduled" },
];

describe("espaço fora do ar (Zona de perigo)", () => {
  it("link público só abre em espaço ativo", async () => {
    const admin = fakeAdmin(ORGS);
    expect(await spaceOpenForPublic(admin, "a")).toBe(true);
    expect(await spaceOpenForPublic(admin, "b")).toBe(false);
    expect(await spaceOpenForPublic(admin, "c")).toBe(false);
    expect(await spaceOpenForPublic(admin, "x")).toBe(false);
    expect(await spaceOpenForPublic(admin, undefined)).toBe(false);
  });

  it("envios automáticos pulam espaço inativo ou com exclusão agendada", async () => {
    const rows = [{ organization_id: "a" }, { organization_id: "b" }, { organization_id: "c" }, { organization_id: "a" }];
    expect(await onlyActiveSpaces(fakeAdmin(ORGS), rows)).toEqual([{ organization_id: "a" }, { organization_id: "a" }]);
    expect(await onlyActiveSpaces(fakeAdmin(ORGS), [])).toEqual([]);
  });
});
