// Bundles the worker and the command-line tools into plain JavaScript for the container.
import { copyFileSync } from "node:fs";
import { build } from "esbuild";

await build({
  entryPoints: { index: "worker/index.ts", migrate: "server/db/migrate.ts", "create-admin": "scripts/create-admin.ts" },
  outdir: "build/worker", bundle: true, platform: "node", format: "esm", target: "node24", packages: "external",
});

// The Codex service has its own small image, so everything it needs goes into one file.
await build({ entryPoints: ["codex/index.ts"], outfile: "build/codex/index.mjs", bundle: true, platform: "node", format: "esm", target: "node24" });
copyFileSync("codex/instructions.md", "build/codex/instructions.md");
