import assert from "node:assert/strict";
import { test } from "node:test";
import { SUPPORT_LINK_PATH, hasSupportLink, setupPathFrom, supportLinkUrl } from "../src/support-link.ts";

test("link do Fale com a gente: monta, reconhece e segue para a configuração inicial", () => {
  assert.equal(supportLinkUrl("https://x.test/"), "https://x.test/dashboard?support=1");
  assert.ok(hasSupportLink(SUPPORT_LINK_PATH) && hasSupportLink("?a=b&support=1"));
  assert.ok(!hasSupportLink("/dashboard") && !hasSupportLink("?support=0") && !hasSupportLink(undefined));
  assert.equal(setupPathFrom(SUPPORT_LINK_PATH), "/setup?support=1");
  assert.equal(setupPathFrom("/clients?tab=x"), "/setup");
});
