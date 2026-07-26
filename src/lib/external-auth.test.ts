import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { hashApiKey, generateApiKey, parseScopes } from "./external-auth";

describe("hashApiKey", () => {
  const ORIGINAL = process.env.API_KEY_PEPPER;
  beforeEach(() => {
    delete process.env.API_KEY_PEPPER;
  });
  afterEach(() => {
    if (ORIGINAL === undefined) delete process.env.API_KEY_PEPPER;
    else process.env.API_KEY_PEPPER = ORIGINAL;
  });

  it("is deterministic for the same raw key and pepper", () => {
    expect(hashApiKey("vk_live_abc")).toBe(hashApiKey("vk_live_abc"));
  });

  it("differs for a different raw key", () => {
    expect(hashApiKey("vk_live_abc")).not.toBe(hashApiKey("vk_live_xyz"));
  });

  it("is sensitive to the pepper — a changed pepper invalidates every stored hash", () => {
    const before = hashApiKey("vk_live_abc");
    process.env.API_KEY_PEPPER = "a-different-pepper";
    expect(hashApiKey("vk_live_abc")).not.toBe(before);
  });
});

describe("generateApiKey", () => {
  it("produces a raw key with the right env prefix and a matching keyHash", () => {
    const k = generateApiKey("live");
    expect(k.raw.startsWith("vk_live_")).toBe(true);
    expect(k.keyHash).toBe(hashApiKey(k.raw));
    expect(k.last4).toBe(k.raw.slice(-4));
  });

  it("produces sandbox keys with the sandbox prefix", () => {
    expect(generateApiKey("sandbox").raw.startsWith("vk_sandbox_")).toBe(true);
  });

  it("never repeats across calls (CSPRNG, not a counter)", () => {
    const a = generateApiKey("live");
    const b = generateApiKey("live");
    expect(a.raw).not.toBe(b.raw);
  });
});

describe("parseScopes — fails closed", () => {
  it("parses a valid JSON string array", () => {
    expect(parseScopes('["extract","read"]')).toEqual(["extract", "read"]);
  });

  it("rejects malformed JSON", () => {
    expect(parseScopes("{not json")).toBeNull();
  });

  it("rejects valid JSON that isn't an array", () => {
    expect(parseScopes('{"extract":true}')).toBeNull();
  });

  it("rejects an array with non-string entries", () => {
    expect(parseScopes("[1,2,3]")).toBeNull();
  });

  it("accepts an empty array (a key with zero scopes, not a corrupt one)", () => {
    expect(parseScopes("[]")).toEqual([]);
  });
});
