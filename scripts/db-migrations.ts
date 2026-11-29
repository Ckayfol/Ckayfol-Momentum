import path from "node:path";
import { closeSync, fsyncSync, openSync } from "node:fs";
import type Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";

export const publicMigrations = { migrationsFolder: path.resolve(__dirname, "../src/db/migrations") };

export function syncPublishedDatabaseDirectory(databasePath: string) {
    // Node does not expose a Windows directory handle that can be flushed.
    if (process.platform === "win32") return;
    const descriptor = openSync(path.dirname(databasePath), "r");
    try {
        fsyncSync(descriptor);
    } finally {
        closeSync(descriptor);
    }
}

export function applyPublicMigrations(sqlite: Database.Database) {
    sqlite.pragma("foreign_keys = ON");
    const db = drizzle(sqlite);
    migrate(db, publicMigrations);
    return db;
}
