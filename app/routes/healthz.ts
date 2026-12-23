import { pool } from "../../server/db/index.ts";

export async function loader() {
  try {
    await pool.query("select 1");
    return new Response("ok");
  } catch {
    return new Response("database unavailable", { status: 503 });
  }
}
