/**
 * AES-256-GCM encryption for OAuth tokens stored in the database.
 * Uses @noble/ciphers for a zero-dependency, audited implementation.
 */
import { gcm } from "@noble/ciphers/aes";
import { randomBytes } from "@noble/ciphers/webcrypto";

function getKey(): Uint8Array {
  const hex = process.env.ENCRYPTION_KEY;
  if (!hex || hex.length !== 64) {
    throw new Error("ENCRYPTION_KEY must be a 64-char hex string (32 bytes)");
  }
  return Uint8Array.from(Buffer.from(hex, "hex"));
}

export function encrypt(plaintext: string): string {
  const key = getKey();
  const nonce = randomBytes(12); // 96-bit nonce for GCM
  const cipher = gcm(key, nonce);
  const data = new TextEncoder().encode(plaintext);
  const ciphertext = cipher.encrypt(data);

  // Store as base64(nonce):base64(ciphertext)
  return (
    Buffer.from(nonce).toString("base64") +
    ":" +
    Buffer.from(ciphertext).toString("base64")
  );
}

export function decrypt(stored: string): string {
  const [nonceB64, ciphertextB64] = stored.split(":");
  if (!nonceB64 || !ciphertextB64) {
    throw new Error("Invalid encrypted token format");
  }
  const key = getKey();
  const nonce = Buffer.from(nonceB64, "base64");
  const ciphertext = Buffer.from(ciphertextB64, "base64");
  const cipher = gcm(key, nonce);
  const plaintext = cipher.decrypt(ciphertext);
  return new TextDecoder().decode(plaintext);
}
