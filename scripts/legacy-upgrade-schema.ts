import type Database from "better-sqlite3";
import { readMigrationFiles } from "drizzle-orm/migrator";
import { publicMigrations } from "./db-migrations";

export class UpgradeError extends Error {}

const coreTables = ["tasks", "time_entries", "comments", "attachments", "requirements", "settings"];

const optionalColumns: Record<string, string[]> = {
    tasks: [
        "parent_task_id", "sort_order", "client_id", "project_id", "subproject_id",
        "assigned_to", "deadline", "eta_hours_x100", "project", "description_content_json",
    ],
    time_entries: ["duration_hours_x100"],
    comments: ["body_content_json"],
    attachments: ["updated_at", "source", "storage_policy"],
};

const legacyTimes = [1778503652620, 1778520057661, 1778537294084, 1778542197629, 1778543591345].map(BigInt);
const checkpoints: Record<string, string[]>[] = [
    {},
    { tasks: ["description_content_json"], comments: ["body_content_json"] },
    { attachments: ["updated_at"] },
    { time_entries: ["duration_hours_x100"] },
    { tasks: ["project", "assigned_to", "deadline", "eta_hours_x100"] },
];
const legacyTaskIndexes = new Map([
    ["idx_tasks_parent_task_id", ["parent_task_id"]],
    ["idx_tasks_parent_sort_order", ["parent_task_id", "sort_order", "created_at"]],
]);

type Column = { name: string; type: string; pk: number; required: number; hidden: number };
type Table = { name: string; columns: Column[]; key: string[]; autoIncrement: boolean; sql: string };
type ObjectInfo = { name: string; type: string; sql: string | null };
type Index = { name: string; unique: number; origin: string; partial: number };
type IndexColumn = { name: string; desc: number; coll: string };
type JournalRow = { hash: string; created_at: bigint };

export function quote(identifier: string) {
    return '"' + identifier.replaceAll('"', '""') + '"';
}

function columns(db: Database.Database, name: string) {
    return db.prepare<[string], Column>(
        'SELECT name, upper(type) AS type, pk, "notnull" AS required, hidden FROM pragma_table_xinfo(?) ORDER BY cid'
    ).all(name);
}

function tables(db: Database.Database) {
    const entries = db.prepare<[], ObjectInfo>(
        "SELECT name, type, sql FROM sqlite_schema WHERE type IN ('table', 'view', 'trigger') ORDER BY name"
    ).all();
    const tables = new Map<string, Table>();
    for (const { type, name, sql } of entries) {
        if (type !== "table" || !sql || !/^CREATE TABLE\b/i.test(sql)) {
            throw new UpgradeError("Views, triggers and virtual tables are unsupported.");
        }
        const tableColumns = columns(db, name);
        tables.set(name, {
            name,
            columns: tableColumns,
            key: tableColumns.filter((column) => column.pk).sort((a, b) => a.pk - b.pk).map((column) => column.name),
            autoIncrement: /\bAUTOINCREMENT\b/i.test(sql),
            sql,
        });
    }
    return tables;
}

function unsupportedTableClause(sql: string) {
    // SQLite PRAGMAs omit CHECK constraints, table options and conflict clauses.
    const bareSql = sql.replace(/--[^\r\n]*|\/\*[\s\S]*?\*\/|'(?:''|[^'])*'|"(?:""|[^"])*"|`(?:``|[^`])*`|\[[^\]]*\]/g, " ");
    return bareSql.match(/\b(?:CHECK|COLLATE|DEFERRABLE|STRICT|WITHOUT\s+ROWID|ON\s+CONFLICT)\b/i)?.[0];
}

function inspectJournal(
    db: Database.Database,
    sourceTables: Map<string, Table>,
    archive: string | undefined
) {
    const journal = sourceTables.get("__drizzle_migrations");
    if (!journal) return "absent";
    const journalColumns = journal.columns.map((column) => column.name).sort().join(",");
    if (journalColumns !== "created_at,hash,id" || journal.columns.some((column) => column.hidden)) {
        throw new UpgradeError("Unsupported Drizzle journal schema.");
    }
    const rows = db.prepare<[], JournalRow>(
        "SELECT hash, created_at FROM __drizzle_migrations ORDER BY created_at"
    ).safeIntegers().all();
    if (!rows.length) return "empty";

    const current = readMigrationFiles(publicMigrations);
    if (rows.some((row) => current.some((migration) =>
        row.created_at === BigInt(migration.folderMillis) || row.hash === migration.hash
    ))) {
        throw new UpgradeError("Source already has a public migration or a conflicting public journal entry.");
    }
    if (rows.some((row, index) =>
        row.created_at !== legacyTimes[index] || typeof row.hash !== "string" || !/^[a-f\d]{64}$/i.test(row.hash)
    )) {
        throw new UpgradeError("Unknown or inconsistent legacy journal sequence.");
    }

    for (const checkpoint of checkpoints.slice(0, rows.length)) {
        for (const [table, names] of Object.entries(checkpoint)) {
            if (names.some((name) => !sourceTables.get(table)?.columns.some((column) => column.name === name))) {
                throw new UpgradeError(`Journal checkpoint conflicts with the physical schema of ${table}.`);
            }
        }
    }

    if (archive) {
        let migrations;
        try {
            migrations = readMigrationFiles({ migrationsFolder: archive });
        } catch {
            throw new UpgradeError("Could not read the supplied legacy migration archive.");
        }
        if (rows.some((row, index) =>
            !migrations[index] ||
            BigInt(migrations[index].folderMillis) !== row.created_at ||
            migrations[index].hash !== row.hash
        )) {
            throw new UpgradeError("Legacy journal checksums do not match the supplied archive.");
        }
    }

    return `legacy-prefix:${rows.length} (${archive ? "archive checksums verified" : "timestamps only; archive not supplied"})`;
}

function inspectIndexes(source: Database.Database, target: Database.Database, table: string) {
    const read = (db: Database.Database) => db.prepare<[string], Index>(
        'SELECT name, "unique", origin, partial FROM pragma_index_list(?) WHERE origin <> \'pk\''
    ).all(table);
    const indexColumns = (db: Database.Database, index: string) => db.prepare<[string], IndexColumn>(
        'SELECT name, "desc", coll FROM pragma_index_xinfo(?) WHERE "key" = 1 ORDER BY seqno'
    ).all(index);
    const known = new Map(read(target).map((index) => [index.name, index]));

    for (const index of read(source)) {
        const current = known.get(index.name);
        const legacy = table === "tasks" ? legacyTaskIndexes.get(index.name) : undefined;
        const expected = current ? indexColumns(target, current.name)
            : legacy?.map((name) => ({ name, desc: 0, coll: "BINARY" }));
        if (
            index.origin !== "c" || index.unique !== (current?.unique ?? 0) ||
            index.partial !== (current?.partial ?? 0) ||
            !expected || JSON.stringify(indexColumns(source, index.name)) !== JSON.stringify(expected)
        ) {
            throw new UpgradeError(`Unsupported index definition in ${table}.`);
        }
    }
}

export function checkIntegrity(db: Database.Database, location: "Source" | "Target") {
    const integrity = db.prepare("PRAGMA integrity_check").pluck().all();
    if (integrity.length !== 1 || integrity[0] !== "ok") {
        throw new UpgradeError(`${location} failed SQLite integrity validation.`);
    }
    if (db.prepare("PRAGMA foreign_key_check").get()) {
        throw new UpgradeError(`${location} contains invalid foreign key references.`);
    }
}

export function inspectLegacySchema(source: Database.Database, target: Database.Database, archive?: string) {
    const sourceTables = tables(source);
    const targetTables = tables(target);
    const journal = inspectJournal(source, sourceTables, archive);
    for (const table of ["__drizzle_migrations", "sqlite_sequence"]) {
        targetTables.delete(table);
        sourceTables.delete(table);
    }
    if (coreTables.some((table) => !sourceTables.has(table))) {
        throw new UpgradeError("Source is missing one or more core legacy tables.");
    }

    for (const [name, old] of sourceTables) {
        const current = targetTables.get(name);
        if (!current) throw new UpgradeError("Unexpected table or interrupted legacy migration.");
        const unsupportedClause = unsupportedTableClause(old.sql);
        if (unsupportedClause) throw new UpgradeError(`Unsupported ${unsupportedClause.toUpperCase()} clause in ${name}.`);
        if (old.key.join(",") !== current.key.join(",")) {
            throw new UpgradeError(`Unsupported primary key in ${name}.`);
        }
        for (const column of old.columns) {
            const expected = current.columns.find((item) => item.name === column.name)?.type ??
                (name === "time_entries" && column.name === "duration_minutes" ? "INTEGER" : undefined);
            if (column.hidden || column.type !== expected) {
                throw new UpgradeError(`Unexpected column definition in ${name}.`);
            }
        }
        for (const column of current.columns) {
            if (!old.columns.some((item) => item.name === column.name) && !optionalColumns[name]?.includes(column.name)) {
                throw new UpgradeError(`Source is missing ${name}.${column.name}.`);
            }
        }
        if (name === "time_entries" && !old.columns.some((column) =>
            column.name === "duration_minutes" || column.name === "duration_hours_x100"
        )) {
            throw new UpgradeError("Source has no supported time duration column.");
        }
        inspectIndexes(source, target, name);

        const foreignKeys = (db: Database.Database) => db.prepare(
            'SELECT seq, "table", "from", "to", on_update, on_delete, "match" FROM pragma_foreign_key_list(?)'
        ).all(name).map((key) => JSON.stringify(key));
        const known = new Set(foreignKeys(target));
        if (foreignKeys(source).some((key) => !known.has(key))) {
            throw new UpgradeError(`Unsupported foreign key definition in ${name}.`);
        }
    }

    return { journal, sourceTables, targetTables };
}

export type LegacySchema = ReturnType<typeof inspectLegacySchema>;
