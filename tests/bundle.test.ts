import { readdirSync, readFileSync } from "node:fs";
import { expect, test } from "vitest";

test("no server code reaches the browser", () => {
  const dir = "build/client/assets/";
  for (const file of readdirSync(dir).filter((f) => f.endsWith(".js"))) {
    expect(readFileSync(dir + file, "utf8"), file).not.toMatch(/DATABASE_URL|MODAL_PROXY|AUTH_SECRET|must_change_password|pg_advisory/);
  }
});
