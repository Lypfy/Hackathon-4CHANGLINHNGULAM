import test from "node:test";
import assert from "node:assert/strict";
import { decideLink } from "../src/services/linkRisk.js";

test("link priority, independent coverage and delay", () => {
  for (const [signals, missing, level] of [
    [["OTP_REQUEST"], ["ai","local"], "RED"],
    [["URL_BLACKLIST"], [], "RED"],
    [["URL_SHORTENER","OTP_REQUEST"], [], "RED"],
    [["URL_OFFICIAL","PASSWORD_REQUEST"], [], "RED"],
    [["LOGIN_REQUEST","BRAND_MISMATCH"], [], "RED"],
    [["URL_SHORTENER"], [], "UNKNOWN"],
    [[], ["context","ai"], "UNKNOWN"],
    [[], ["local"], "YELLOW"],
    [["URL_AGE_UNKNOWN"], ["context"], "GREEN"],
    [["URL_TYPOSQUAT"], ["context"], "YELLOW"],
    [["OTP_REQUEST"], ["context"], "RED"],
    [["URL_SHORTENER"], ["context"], "UNKNOWN"],
    [[], ["ai","ai"], "YELLOW"],
    [["URL_TYPOSQUAT"], [], "YELLOW"],
    [["URL_NEW_DOMAIN"], [], "GREEN"],
  ]) {
    const result = decideLink({url:"https://a.example/", signals, quotes:[], missing});
    assert.equal(result.level, level);
    assert.equal(result.waitMs, ["UNKNOWN","RED"].includes(level) ? 10000 : 0);
  }
});
