import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { openSecret, sealSecret, secretHint } from "./secret-box";

describe("secret box", () => {
  beforeEach(() => vi.stubEnv("AUTH_SECRET", "test-auth-secret-at-least-32-chars-long"));
  afterEach(() => vi.unstubAllEnvs());

  it("round-trips a secret and never stores it in plain text", () => {
    const sealed = sealSecret("sk-live-1234567890abcd");
    expect(sealed).not.toContain("sk-live");
    expect(sealed.startsWith("v1:")).toBe(true);
    expect(openSecret(sealed)).toBe("sk-live-1234567890abcd");
  });

  it("uses a fresh IV each time", () => {
    expect(sealSecret("same")).not.toBe(sealSecret("same"));
  });

  it("detects tampering", () => {
    const [v, iv, tag, data] = sealSecret("sk-live-1234").split(":");
    const flipped = Buffer.from(data, "base64");
    flipped[0] ^= 1;
    expect(() => openSecret([v, iv, tag, flipped.toString("base64")].join(":"))).toThrow();
  });

  it("fails when AUTH_SECRET changes", () => {
    const sealed = sealSecret("sk-live-1234");
    vi.stubEnv("AUTH_SECRET", "a-completely-different-secret-value-123");
    expect(() => openSecret(sealed)).toThrow();
  });

  it("refuses to seal without AUTH_SECRET instead of storing plain text", () => {
    vi.stubEnv("AUTH_SECRET", "");
    expect(() => sealSecret("sk-live-1234")).toThrow(/AUTH_SECRET/);
  });

  it("hints with the last 4 characters only", () => {
    expect(secretHint("sk-or-v1-abcdef9876")).toBe("••••9876");
    expect(secretHint("abc")).toBe("••••");
  });
});
