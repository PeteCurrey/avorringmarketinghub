import { describe, expect, it, beforeAll } from "vitest";
import { createOwnerToken, hashPassword, verifyOwnerToken, verifyPassword } from "@/lib/auth/owner";
import { checkRateLimit } from "@/lib/rate-limit";

beforeAll(() => {
  process.env.MARKETING_AUTH_SECRET = "test-marketing-auth-secret-32-chars-min";
});

describe("Owner authentication primitives", () => {
  it("hashes and verifies scrypt passwords accurately", () => {
    const hash = hashPassword("AvorriaOwner2026!");
    expect(verifyPassword("AvorriaOwner2026!", hash)).toBe(true);
    expect(verifyPassword("WrongPassword2026!", hash)).toBe(false);
    expect(verifyPassword("AvorriaOwner2026!", "invalid-format")).toBe(false);
  });

  it("signs and verifies owner session tokens and rejects tampered tokens", () => {
    const token = createOwnerToken("staff-first-owner", 3);
    const verified = verifyOwnerToken(token);
    expect(verified).toEqual({ id: "staff-first-owner", v: 3 });

    const [body, sig] = token.split(".");
    const tampered = `${body}.${sig.slice(0, -1)}x`;
    expect(verifyOwnerToken(tampered)).toBeNull();
    expect(verifyOwnerToken(undefined)).toBeNull();

    // Expired token rejection
    const expiredBody = Buffer.from(JSON.stringify({ id: "staff-first-owner", v: 3, exp: Date.now() - 1000 })).toString("base64url");
    expect(verifyOwnerToken(`${expiredBody}.${sig}`)).toBeNull();
  });

  it("enforces per-key rate limits", () => {
    const key = `test-ip-${Date.now()}`;
    expect(checkRateLimit(key, 2, 60_000).allowed).toBe(true);
    expect(checkRateLimit(key, 2, 60_000).allowed).toBe(true);
    expect(checkRateLimit(key, 2, 60_000).allowed).toBe(false);
  });
});
