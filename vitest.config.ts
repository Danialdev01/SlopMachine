import { defineConfig } from "vitest/config";
import { testEnv } from "./tests/env.ts";

export default defineConfig({
  test: { globalSetup: "./tests/setup.ts", env: testEnv, include: ["tests/**/*.test.ts"], fileParallelism: false, testTimeout: 30_000, hookTimeout: 60_000 },
});
