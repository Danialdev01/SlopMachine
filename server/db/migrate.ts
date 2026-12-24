import path from "node:path";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { db, pool } from "./index.ts";

await migrate(db, { migrationsFolder: path.resolve("server/db/migrations") });
await pool.end();
console.log("Database is up to date.");
