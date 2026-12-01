/**
 * Numbered migrations: db/migrations/NNN_name.sql, applied once each, in order, after db/schema.sql
 * (which stays the idempotent base). scripts/migrate.ts records each one in schema_migrations.
 */
export const MIGRATION_FILE = /^\d{3}_[a-z0-9_-]+\.sql$/;

/** The files still to apply, in number order; anything that isn't a migration file is left out. */
export function pendingMigrations(files: string[], applied: Set<string>): string[] {
  return files.filter((f) => MIGRATION_FILE.test(f) && !applied.has(f)).sort();
}
