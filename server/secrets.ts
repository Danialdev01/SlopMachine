import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { env } from "./env.ts";

/** AES-256-GCM. `name` is bound to the value, so one stored secret cannot be swapped for another. */
export function seal(name: string, value: unknown) {
  const iv = randomBytes(12), cipher = createCipheriv("aes-256-gcm", key(), iv).setAAD(Buffer.from(name));
  const body = Buffer.concat([cipher.update(JSON.stringify(value), "utf8"), cipher.final()]);
  return ["v1", iv, cipher.getAuthTag(), body].map((part) => (typeof part === "string" ? part : part.toString("base64url"))).join(".");
}

export function open<T>(name: string, sealed: string): T {
  const [version, iv, tag, body] = sealed.split(".");
  try {
    if (version !== "v1") throw new Error();
    const decipher = createDecipheriv("aes-256-gcm", key(), Buffer.from(iv!, "base64url")).setAAD(Buffer.from(name)).setAuthTag(Buffer.from(tag!, "base64url"));
    return JSON.parse(Buffer.concat([decipher.update(Buffer.from(body!, "base64url")), decipher.final()]).toString("utf8")) as T;
  } catch {
    throw new Error("A stored key cannot be read. ENCRYPTION_KEY has probably changed; connect the service again.");
  }
}

function key() {
  if (!env.ENCRYPTION_KEY) throw new Error("ENCRYPTION_KEY is not set, so keys cannot be stored.");
  return env.ENCRYPTION_KEY;
}
