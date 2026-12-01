import fs from "node:fs";
import path from "node:path";
import { getMigrations } from "better-auth/db/migration";
import { auth } from "../src/lib/server/auth";
import { pool } from "../src/lib/server/db";
import { pendingMigrations } from "../src/lib/server/migrations";

/** Applies db/migrations/NNN_*.sql not yet in schema_migrations, one transaction each, under a lock so two deploys can't run them twice. */
async function runNumbered() {
  const dir = path.join(process.cwd(), "db", "migrations");
  const files = fs.existsSync(dir) ? fs.readdirSync(dir) : [];
  const client = await pool().connect();
  try {
    await client.query("SELECT pg_advisory_lock(7351)");
    await client.query("CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())");
    const applied = new Set((await client.query<{ name: string }>("SELECT name FROM schema_migrations")).rows.map((r) => r.name));
    for (const file of pendingMigrations(files, applied)) {
      await client.query("BEGIN");
      try {
        await client.query(fs.readFileSync(path.join(dir, file), "utf8"));
        await client.query("INSERT INTO schema_migrations (name) VALUES ($1)", [file]);
        await client.query("COMMIT");
        console.log(`Migration appliquée : ${file}`);
      } catch (e) {
        await client.query("ROLLBACK");
        throw new Error(`Migration ${file} : ${e instanceof Error ? e.message : String(e)}`);
      }
    }
  } finally {
    await client.query("SELECT pg_advisory_unlock(7351)").catch(() => undefined);
    client.release();
  }
}

/** Creates or updates every table: better-auth's first, then the app's (which reference "user"), then the numbered migrations. */
async function main() {
  const { runMigrations, toBeCreated, toBeAdded } = await getMigrations(auth.options);
  if (toBeCreated.length || toBeAdded.length) {
    console.log(`Tables de connexion : ${toBeCreated.map((t) => t.table).join(", ") || "colonnes ajoutées"}`);
    await runMigrations();
  }
  const sql = fs.readFileSync(path.join(process.cwd(), "db", "schema.sql"), "utf8");
  await pool().query(sql);
  await runNumbered();
  console.log("Base de données à jour.");
  await pool().end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
