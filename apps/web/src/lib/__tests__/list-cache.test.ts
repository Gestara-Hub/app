import { describe, expect, it } from "vitest";
import { QueryClient } from "@tanstack/react-query";
import { byName, filterAtIndex, findListItem, matchesCatalogFilter, putListItem, removeListItem } from "../list-cache";

// Item salvo direto na lista guardada (19/12/2026, doc 07 §2.11).

type Plan = { id: string; name: string; status: string; period: string };
const plan = (id: string, name: string, status = "active", period = "monthly"): Plan => ({ id, name, status, period });
const opts = { filterOf: filterAtIndex(2), matches: matchesCatalogFilter, compare: byName };

function seeded() {
  const qc = new QueryClient();
  qc.setQueryData(["billing", "plans", undefined], [plan("a", "Anual"), plan("c", "Mensal")]);
  qc.setQueryData(["billing", "plans", { status: "active" }], [plan("a", "Anual"), plan("c", "Mensal")]);
  qc.setQueryData(["billing", "plans", { search: "anu" }], [plan("a", "Anual")]);
  return qc;
}
const names = (qc: QueryClient, key: unknown[]) => (qc.getQueryData<Plan[]>(key) ?? []).map((p) => p.name);

describe("putListItem", () => {
  it("novo entra na ordem, só nas listas cujo filtro ele atende", () => {
    const qc = seeded();
    putListItem(qc, ["billing", "plans"], plan("b", "Bimestral"), opts);
    expect(names(qc, ["billing", "plans", undefined])).toEqual(["Anual", "Bimestral", "Mensal"]);
    expect(names(qc, ["billing", "plans", { status: "active" }])).toEqual(["Anual", "Bimestral", "Mensal"]);
    expect(names(qc, ["billing", "plans", { search: "anu" }])).toEqual(["Anual"]);
  });

  it("editado troca no lugar; inativado sai da lista de ativos e fica na sem filtro", () => {
    const qc = seeded();
    putListItem(qc, ["billing", "plans"], plan("c", "Mensal", "inactive"), opts);
    expect(qc.getQueryData<Plan[]>(["billing", "plans", undefined])?.find((p) => p.id === "c")?.status).toBe("inactive");
    expect(names(qc, ["billing", "plans", { status: "active" }])).toEqual(["Anual"]);
    // Renomeado: sai da busca que não casa mais com o nome novo e muda de lugar na ordem.
    putListItem(qc, ["billing", "plans"], plan("a", "Trimestral"), opts);
    expect(names(qc, ["billing", "plans", { search: "anu" }])).toEqual([]);
    expect(names(qc, ["billing", "plans", undefined])).toEqual(["Mensal", "Trimestral"]);
  });

  it("lista que não foi lida fica como está", () => {
    const qc = new QueryClient();
    putListItem(qc, ["billing", "plans"], plan("a", "Anual"), opts);
    expect(qc.getQueryData(["billing", "plans", undefined])).toBeUndefined();
  });
});

describe("removeListItem e findListItem", () => {
  it("tira de todas as listas e acha o guardado", () => {
    const qc = seeded();
    expect(findListItem<Plan>(qc, ["billing", "plans"], "c")?.name).toBe("Mensal");
    removeListItem(qc, ["billing", "plans"], "a");
    expect(names(qc, ["billing", "plans", undefined])).toEqual(["Mensal"]);
    expect(names(qc, ["billing", "plans", { search: "anu" }])).toEqual([]);
    expect(findListItem(qc, ["billing", "plans"], "a")).toBeUndefined();
  });
});
