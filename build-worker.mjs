// Bundles the worker and the command-line tools into plain JavaScript for the container.
import { copyFileSync, cpSync } from "node:fs";
import { build } from "esbuild";

await build({
  entryPoints: { index: "worker/index.ts", migrate: "server/db/migrate.ts", "create-admin": "scripts/create-admin.ts" },
  outdir: "build/worker", bundle: true, platform: "node", format: "esm", target: "node24", packages: "external",
});

// The Codex service has its own small image, so everything it needs goes into one file.
await build({ entryPoints: ["codex/index.ts"], outfile: "build/codex/index.mjs", bundle: true, platform: "node", format: "esm", target: "node24" });
copyFileSync("codex/instructions.md", "build/codex/instructions.md");
// server/pack.ts looks for the caption font next to the file it runs from.
for (const part of ["server", "worker", "codex"]) cpSync("server/fonts", `build/${part}/fonts`, { recursive: true });
