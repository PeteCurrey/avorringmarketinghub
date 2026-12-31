import crypto from "crypto";

/** Locks a secret before it's saved, so a copy of the database alone can't be used to sign in anywhere. */
function key(): Buffer {
  const secret = process.env.MARKETING_AUTH_SECRET;
  if (!secret || secret.length < 16) throw new Error("MARKETING_AUTH_SECRET must be set before an account can be linked.");
  return Buffer.from(crypto.hkdfSync("sha256", secret, "", "avorria-marketing:linked-accounts", 32));
}

export function seal(text: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key(), iv);
  const body = Buffer.concat([cipher.update(text, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64url");
}

/** The original text, or null if it was changed or locked with a different secret. */
export function unseal(sealed: string): string | null {
  try {
    const raw = Buffer.from(sealed, "base64url");
    const decipher = crypto.createDecipheriv("aes-256-gcm", key(), raw.subarray(0, 12));
    decipher.setAuthTag(raw.subarray(12, 28));
    return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}
