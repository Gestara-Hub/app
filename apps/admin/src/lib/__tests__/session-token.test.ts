import { describe, expect, it } from "vitest";
import {
  SESSION_IDLE_SECONDS,
  SESSION_MAX_AGE_SECONDS,
  signSessionSeen,
  signSessionStart,
  verifySessionStart,
} from "../session-token";

const SECRET = "x".repeat(40);
const USER = "11111111-1111-1111-1111-111111111111";
const T0 = Date.UTC(2026, 9, 24, 12, 0, 0);
const HOUR = 60 * 60 * 1000;

describe("tempo de sessão do painel (12 horas sem uso, 7 dias no máximo)", () => {
  it("vale logo depois de entrar e até quase 12 horas sem uso", () => {
    const token = signSessionStart(SECRET, USER, T0);
    expect(verifySessionStart(SECRET, USER, token, T0 + 1000)).toEqual({ ok: true, startedAtMs: T0, lastSeenAtMs: T0 });
    expect(verifySessionStart(SECRET, USER, token, T0 + SESSION_IDLE_SECONDS * 1000 - 1).ok).toBe(true);
  });

  it("cai com 12 horas sem uso", () => {
    const token = signSessionStart(SECRET, USER, T0);
    expect(verifySessionStart(SECRET, USER, token, T0 + SESSION_IDLE_SECONDS * 1000)).toEqual({ ok: false, reason: "idle" });
    const seen = signSessionSeen(SECRET, USER, T0 + 3 * HOUR);
    expect(verifySessionStart(SECRET, USER, token, T0 + 15 * HOUR, seen)).toEqual({ ok: false, reason: "idle" });
  });

  it("o uso renova o prazo: 2 dias depois da entrada ainda vale", () => {
    const token = signSessionStart(SECRET, USER, T0);
    const seen = signSessionSeen(SECRET, USER, T0 + 40 * HOUR);
    expect(verifySessionStart(SECRET, USER, token, T0 + 48 * HOUR, seen)).toEqual({
      ok: true,
      startedAtMs: T0,
      lastSeenAtMs: T0 + 40 * HOUR,
    });
  });

  it("vence com 7 dias desde a entrada, mesmo em uso", () => {
    const token = signSessionStart(SECRET, USER, T0);
    const end = T0 + SESSION_MAX_AGE_SECONDS * 1000;
    const seen = signSessionSeen(SECRET, USER, end - HOUR);
    expect(verifySessionStart(SECRET, USER, token, end - 1, seen).ok).toBe(true);
    expect(verifySessionStart(SECRET, USER, token, end, seen)).toEqual({ ok: false, reason: "expired" });
  });

  it("recusa cookie ausente, adulterado, de outro usuário ou assinado com outro segredo", () => {
    const token = signSessionStart(SECRET, USER, T0);
    expect(verifySessionStart(SECRET, USER, undefined, T0)).toEqual({ ok: false, reason: "missing" });
    // O navegador tenta estender o início: a assinatura não confere.
    const forged = token.replace(String(T0), String(T0 + HOUR));
    expect(verifySessionStart(SECRET, USER, forged, T0 + 10 * HOUR)).toEqual({ ok: false, reason: "invalid" });
    expect(verifySessionStart(SECRET, "22222222-2222-2222-2222-222222222222", token, T0).ok).toBe(false);
    expect(verifySessionStart("y".repeat(40), USER, token, T0).ok).toBe(false);
    expect(verifySessionStart(SECRET, USER, "lixo", T0).ok).toBe(false);
  });

  it("recusa último uso forjado, de outro usuário ou o cookie de início no lugar dele", () => {
    const token = signSessionStart(SECRET, USER, T0);
    const now = T0 + 20 * HOUR;
    const forged = signSessionSeen(SECRET, USER, T0 + HOUR).replace(String(T0 + HOUR), String(now));
    expect(verifySessionStart(SECRET, USER, token, now, forged)).toEqual({ ok: false, reason: "invalid" });
    expect(verifySessionStart(SECRET, USER, token, now, signSessionSeen("y".repeat(40), USER, now))).toEqual({ ok: false, reason: "invalid" });
    const other = signSessionSeen(SECRET, "22222222-2222-2222-2222-222222222222", now);
    expect(verifySessionStart(SECRET, USER, token, now, other)).toEqual({ ok: false, reason: "invalid" });
    expect(verifySessionStart(SECRET, USER, token, now, signSessionStart(SECRET, USER, now))).toEqual({ ok: false, reason: "invalid" });
  });

  it("recusa início ou último uso no futuro (relógio adulterado)", () => {
    expect(verifySessionStart(SECRET, USER, signSessionStart(SECRET, USER, T0 + HOUR), T0)).toEqual({ ok: false, reason: "invalid" });
    const token = signSessionStart(SECRET, USER, T0);
    expect(verifySessionStart(SECRET, USER, token, T0, signSessionSeen(SECRET, USER, T0 + HOUR))).toEqual({ ok: false, reason: "invalid" });
  });
});
