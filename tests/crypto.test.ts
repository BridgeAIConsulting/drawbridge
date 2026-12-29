import { describe, expect, it, vi } from "vitest";
import "./helpers";
import { decrypt, encrypt, manageToken, readManageToken, seal, unseal } from "@/lib/crypto";

const id = "0b8f8a52-6f0c-4c1e-9a55-0d2f5f3f7a11";

describe("crypto", () => {
  it("round-trips encrypted values and rejects changed ones", () => {
    const sealed = encrypt("refresh-token");
    expect(sealed).not.toContain("refresh");
    expect(decrypt(sealed)).toBe("refresh-token");
    const raw = Buffer.from(sealed, "base64url");
    raw[raw.length - 1] ^= 1;
    expect(() => decrypt(raw.toString("base64url"))).toThrow();
  });
  it("accepts only genuine manage links", () => {
    const token = manageToken(id);
    expect(readManageToken(token)).toBe(id);
    expect(readManageToken(token.replace("0b8", "1b8"))).toBeNull();
    expect(readManageToken(id)).toBeNull();
    expect(readManageToken("")).toBeNull();
  });
  it("expires signed cookies and keeps their purposes apart", () => {
    const value = seal("setup", { ok: true }, 60);
    expect(unseal("setup", value)).toEqual({ ok: true });
    expect(unseal("oauth", value)).toBeNull();
    vi.useFakeTimers({ now: Date.now() + 61_000 });
    expect(unseal("setup", value)).toBeNull();
    vi.useRealTimers();
  });
});
