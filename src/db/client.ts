import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { getDatabasePath } from "./config";
import * as schema from "./schema";

const sqlite = new Database(getDatabasePath(), { fileMustExist: true });
sqlite.pragma("foreign_keys = ON");

export const db = drizzle(sqlite, { schema });

export type AppTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
