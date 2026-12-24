const base = Number(process.env.TEST_PORT_BASE ?? 55430);
export const PG_PORT = base + 9, MODAL_PORT = base + 8, CODEX_PORT = base + 7, ELEVENLABS_PORT = base + 6;
export const testEnv = {
  NODE_ENV: "test",
  DATABASE_URL: `postgres://test@127.0.0.1:${PG_PORT}/slopmachine_test`,
  APP_URL: "http://app.test",
  AUTH_SECRET: "test-secret-test-secret-test-secret-test",
  STORAGE_DIR: `/tmp/slopmachine-test-storage-${base}`,
  ENCRYPTION_KEY: Buffer.alloc(32, 7).toString("base64"),
  CODEX_SERVICE_URL: `http://127.0.0.1:${CODEX_PORT}`,
  CODEX_SERVICE_TOKEN: "test-codex-token-test-codex-token-test",
  ELEVENLABS_URL: `http://127.0.0.1:${ELEVENLABS_PORT}`,
  WORKER_CHECK_SECONDS: "1",
};
