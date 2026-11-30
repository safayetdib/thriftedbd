/**
 * Encrypts third-party API keys stored in the database (AES-256-GCM, key
 * derived from AUTH_SECRET), so a leaked DB dump doesn't leak the keys.
 * Format: `v1:<iv>:<auth tag>:<ciphertext>`, each part base64.
 * Rotating AUTH_SECRET makes stored keys unreadable - they must be re-entered.
 */
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "crypto";

function encryptionKey() {
  const secret = process.env.AUTH_SECRET?.trim();
  if (!secret) throw new Error("AUTH_SECRET is not set - can't store API keys securely");
  return Buffer.from(hkdfSync("sha256", secret, "thriftedbd", "ai-provider-api-key", 32));
}

export function sealSecret(plain: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return ["v1", iv, cipher.getAuthTag(), data]
    .map((p) => (typeof p === "string" ? p : p.toString("base64")))
    .join(":");
}

export function openSecret(sealed: string) {
  const [version, iv, tag, data] = sealed.split(":");
  if (version !== "v1" || !iv || !tag || !data) throw new Error("Unrecognised secret format");
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), Buffer.from(iv, "base64"));
  decipher.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([decipher.update(Buffer.from(data, "base64")), decipher.final()]).toString(
    "utf8",
  );
}

/** What the admin UI may show: the last 4 characters, never the key. */
export function secretHint(plain: string) {
  return plain.length > 8 ? `••••${plain.slice(-4)}` : "••••";
}
