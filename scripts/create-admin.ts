// Creates the first admin: npm run admin -- "Name" name@example.com
import { eq } from "drizzle-orm";
import { auth, temporaryPassword } from "../server/auth.ts";
import { db, pool } from "../server/db/index.ts";
import { user } from "../server/db/schema.ts";

const [name, email] = process.argv.slice(2);
if (!name || !email?.includes("@")) {
  console.error('Usage: npm run admin -- "Name" name@example.com');
  process.exit(2);
}
let code = 0;
if ((await db.select({ id: user.id }).from(user).where(eq(user.email, email.toLowerCase()))).length) {
  console.error("That email already has an account. Another admin can reset its password on the People page.");
  code = 1;
} else {
  const password = temporaryPassword();
  await auth.api.createUser({ body: { name, email, password, role: "admin" } });
  console.log(`Admin created.\nTemporary password (shown only once): ${password}\nYou will choose your own password when you first sign in.`);
}
await pool.end();
process.exit(code);
