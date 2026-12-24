import { existsSync } from "node:fs";
import path from "node:path";
import { z } from "zod";

// Values already set in the environment win over the file.
if (existsSync(".env")) process.loadEnvFile(".env");

const blank = (value: unknown) => (value === "" ? undefined : value);

const schema = z.object({
  DATABASE_URL: z.string().min(1),
  APP_URL: z.preprocess(blank, z.url().default("http://localhost:3000")),
  AUTH_SECRET: z.preprocess(blank, z.string().min(32).optional()),
  STORAGE_DIR: z.preprocess(blank, z.string().default("./storage")),
  // 32 random bytes in base64. Protects the stored service keys.
  ENCRYPTION_KEY: z.preprocess(blank, z.string().transform((v) => Buffer.from(v, "base64")).refine((v) => v.length === 32).optional()),
  CODEX_SERVICE_URL: z.preprocess(blank, z.url().default("http://127.0.0.1:3200")),
  CODEX_SERVICE_TOKEN: z.preprocess(blank, z.string().min(32).optional()),
  // Tests point these at stand-ins.
  ELEVENLABS_URL: z.preprocess(blank, z.url().default("https://api.elevenlabs.io")),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  // Names only: never print the values.
  throw new Error("Missing or invalid settings: " + [...new Set(parsed.error.issues.map((i) => i.path.join(".")))].join(", "));
}

export const env = {
  ...parsed.data,
  APP_URL: parsed.data.APP_URL.replace(/\/$/, ""),
  STORAGE_DIR: path.resolve(parsed.data.STORAGE_DIR),
};
