import { describe, expect, it } from "vitest";
import { pendingMigrations } from "../migrations";

describe("numbered migrations", () => {
  it("keeps the files not applied yet, in number order", () => {
    expect(pendingMigrations(["003_c.sql", "001_a.sql", "002_b.sql"], new Set(["002_b.sql"]))).toEqual(["001_a.sql", "003_c.sql"]);
  });

  it("leaves out anything that isn't a numbered .sql file", () => {
    expect(pendingMigrations(["README.md", "1_bad.sql", "004_ok.sql", "005_notes.txt", ".gitkeep"], new Set())).toEqual(["004_ok.sql"]);
  });

  it("the migrations in db/migrations follow the naming rule", async () => {
    const fs = await import("node:fs");
    const path = await import("node:path");
    const files = fs.readdirSync(path.join(process.cwd(), "db", "migrations"));
    expect(files.length).toBeGreaterThan(0);
    expect(pendingMigrations(files, new Set())).toEqual([...files].sort());
  });
});
