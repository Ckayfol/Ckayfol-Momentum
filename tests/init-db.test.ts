import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test, type TestContext } from "node:test";
import { pathToFileURL } from "node:url";
import Database from "better-sqlite3";
import { getTableName, is } from "drizzle-orm";
import { getTableConfig, SQLiteTable } from "drizzle-orm/sqlite-core";
import * as schema from "../src/db/schema";
import { LOCAL_UPLOAD_PROVIDER_KEY } from "../src/lib/files";
import { DEFAULT_TASK_ASSIGNEE } from "../src/lib/task-assignee";
import { providerManifestFileName, readProviderManifest } from "../src/lib/local-provider-identity";

const projectRoot = path.resolve(__dirname, "..");
const initializer = path.join(projectRoot, "scripts/init-db.ts");
const tsxLoader = pathToFileURL(require.resolve("tsx")).href;

function setup(t: TestContext) {
    const directory = mkdtempSync(path.join(tmpdir(), "ckayfol-init-test-"));
    t.after(() => rmSync(directory, { recursive: true, force: true }));

    const databasePath = path.join(directory, "app.sqlite");
    const uploadRoot = path.join(directory, "uploads");

    function initialize() {
        const result = spawnSync(process.execPath, ["--import", tsxLoader, initializer], {
            cwd: directory,
            env: { ...process.env, DATABASE_URL: databasePath, UPLOAD_DIR: uploadRoot },
            encoding: "utf8",
            timeout: 30_000,
        });
        assert.ifError(result.error);
        return result;
    }

    return { directory, databasePath, uploadRoot, initialize };
}

function sqlDefault(value: unknown): string | null {
    if (value === undefined) return null;
    if (typeof value === "string") return "'" + value.replaceAll("'", "''") + "'";
    assert.ok(typeof value === "number" || typeof value === "boolean");
    return String(value);
}

function assertSchemaMatches(sqlite: Database.Database) {
    const expectedTables = Object.values(schema).filter((table) => is(table, SQLiteTable));
    const actualTables = sqlite.prepare(
        "SELECT name FROM sqlite_schema WHERE type = 'table' AND name NOT IN ('sqlite_sequence', '__drizzle_migrations') ORDER BY name"
    ).pluck().all();
    assert.deepEqual(actualTables, expectedTables.map(getTableName).sort());

    for (const table of expectedTables) {
        const { name, columns, foreignKeys, indexes, primaryKeys } = getTableConfig(table);
        const primaryKeyColumns = primaryKeys[0]?.columns ?? columns.filter((column) => column.primary);
        const actualColumns = sqlite.prepare(
            'SELECT name, type, "notnull" AS required, dflt_value AS defaultValue, pk FROM pragma_table_xinfo(?) ORDER BY cid'
        ).all(name);
        const expectedColumns = columns.map((column) => ({
            name: column.name,
            type: column.getSQLType().toUpperCase(),
            required: Number(column.notNull),
            defaultValue: sqlDefault(column.default),
            pk: primaryKeyColumns.findIndex((keyColumn) => keyColumn === column) + 1,
        }));
        assert.deepEqual(actualColumns, expectedColumns, `Columns in ${name}`);

        const tableDefinition = sqlite.prepare("SELECT sql FROM sqlite_schema WHERE name = ?")
            .pluck().get(name);
        assert.equal(
            /\bAUTOINCREMENT\b/i.test(String(tableDefinition)),
            columns.some((column) => "autoIncrement" in column && column.autoIncrement === true),
            `AUTOINCREMENT in ${name}`
        );

        const actualForeignKeys = sqlite.prepare(
            'SELECT "from" AS source, "table" AS target, "to" AS destination, on_update AS onUpdate, on_delete AS onDelete FROM pragma_foreign_key_list(?)'
        ).all(name);
        const expectedForeignKeys = foreignKeys.flatMap((key) => {
            const reference = key.reference();
            return reference.columns.map((column, index) => ({
                source: column.name,
                target: getTableName(reference.foreignTable),
                destination: reference.foreignColumns[index].name,
                onUpdate: (key.onUpdate ?? "no action").toUpperCase(),
                onDelete: (key.onDelete ?? "no action").toUpperCase(),
            }));
        });
        const sortKeys = (keys: unknown[]) => keys.map((key) => JSON.stringify(key)).sort();
        assert.deepEqual(sortKeys(actualForeignKeys), sortKeys(expectedForeignKeys), `Foreign keys in ${name}`);

        const actualIndexes = sqlite.prepare<[string], { name: string; unique: number; partial: number }>(
            `SELECT name, "unique", partial FROM pragma_index_list(?) WHERE origin = 'c'`
        ).all(name);
        const indexColumns = sqlite.prepare("SELECT name FROM pragma_index_info(?) ORDER BY seqno").pluck();
        const expectedIndexes = indexes.map(({ config }) => {
            assert.ok(config.name);
            return {
                name: config.name,
                unique: Number(config.unique),
                partial: Number(Boolean(config.where)),
                columns: config.columns.map((column) => {
                    assert.ok("name" in column);
                    return column.name;
                }),
            };
        });
        assert.deepEqual(
            sortKeys(actualIndexes.map((index) => ({ ...index, columns: indexColumns.all(index.name) }))),
            sortKeys(expectedIndexes),
            `Indexes in ${name}`
        );
    }
}

test("initializes the complete Drizzle schema, migration journal and managed local provider", (t) => {
    const fixture = setup(t);
    const result = fixture.initialize();
    assert.equal(result.status, 0, result.stderr);
    assert.ok(existsSync(fixture.uploadRoot));

    const sqlite = new Database(fixture.databasePath, { fileMustExist: true });
    try {
        sqlite.pragma("foreign_keys = ON");
        assertSchemaMatches(sqlite);
        assert.deepEqual(sqlite.pragma("foreign_key_check"), []);

        const providerRows = sqlite.prepare(
            "SELECT provider_key, name, provider_type, role, enabled, priority, config_json FROM storage_providers"
        ).all();
        const manifest = readProviderManifest(fixture.uploadRoot);
        assert.equal(manifest?.providerKey, LOCAL_UPLOAD_PROVIDER_KEY);
        assert.match(manifest?.identity ?? "", /^[0-9a-f-]{36}$/);
        assert.deepEqual(providerRows, [{
            provider_key: LOCAL_UPLOAD_PROVIDER_KEY,
            name: "Local Upload Storage",
            provider_type: "local_folder",
            role: "primary",
            enabled: 1,
            priority: 0,
            config_json: JSON.stringify({ rootPath: fixture.uploadRoot, managed: true, detachable: false, identity: manifest?.identity }),
        }]);

        const baselineSql = readFileSync(path.join(projectRoot, "src/db/migrations/0000_baseline.sql"));
        const hash = createHash("sha256").update(baselineSql).digest("hex");
        assert.deepEqual(sqlite.prepare("SELECT hash FROM __drizzle_migrations").all(), [{ hash }]);

        const now = "2026-01-01T00:00:00.000Z";
        sqlite.prepare("INSERT INTO tasks (title, created_at, updated_at) VALUES (?, ?, ?)").run("Example task", now, now);
        assert.equal(sqlite.prepare("SELECT assigned_to FROM tasks").pluck().get(), DEFAULT_TASK_ASSIGNEE);
        const insertAttachment = sqlite.prepare(
            "INSERT INTO attachments (task_id, file_name, mime_type, size_bytes, type, created_at, updated_at) VALUES (404, 'example.txt', 'text/plain', 0, 'attachment', ?, ?)"
        );
        assert.throws(() => insertAttachment.run(now, now), { code: "SQLITE_CONSTRAINT_FOREIGNKEY" });
    } finally {
        sqlite.close();
    }
});

test("repeated initialization refuses an initialized database without altering its data", (t) => {
    const fixture = setup(t);
    const first = fixture.initialize();
    assert.equal(first.status, 0, first.stderr);

    const sqlite = new Database(fixture.databasePath, { fileMustExist: true });
    try {
        sqlite.pragma("foreign_keys = ON");
        const now = "2026-01-01T00:00:00.000Z";
        sqlite.prepare(
            "INSERT INTO tasks (id, title, assigned_to, created_at, updated_at) VALUES (17, 'Example task', 'Example assignee', ?, ?)"
        ).run(now, now);
        sqlite.prepare(
            "INSERT INTO attachments (id, task_id, file_name, mime_type, size_bytes, type, created_at, updated_at) VALUES (29, 17, 'example.txt', 'text/plain', 0, 'attachment', ?, ?)"
        ).run(now, now);
        sqlite.prepare(
            "INSERT INTO attachment_storage_objects (id, attachment_id, provider_id, object_role, file_name, mime_type, size_bytes, created_at, updated_at) SELECT 41, 29, id, 'original', 'example.txt', 'text/plain', 0, ?, ? FROM storage_providers WHERE provider_key = ?"
        ).run(now, now, LOCAL_UPLOAD_PROVIDER_KEY);
        assert.deepEqual(sqlite.pragma("foreign_key_check"), []);
        assert.deepEqual(sqlite.prepare("SELECT id, attachment_id FROM attachment_storage_objects").all(), [
            { id: 41, attachment_id: 29 },
        ]);
    } finally {
        sqlite.close();
    }

    const before = readFileSync(fixture.databasePath);
    const repeated = fixture.initialize();
    assert.equal(repeated.status, 1);
    assert.match(repeated.stderr, /already exists/);
    assert.ok(readFileSync(fixture.databasePath).equals(before), "Existing database bytes changed");
    assert.deepEqual(readdirSync(fixture.uploadRoot), [providerManifestFileName]);
});

test("refuses a legacy database without opening or changing it", (t) => {
    const fixture = setup(t);
    const sqlite = new Database(fixture.databasePath);
    try {
        sqlite.exec("CREATE TABLE tasks (id INTEGER PRIMARY KEY, assigned_to TEXT); INSERT INTO tasks VALUES (7, 'Example assignee');");
    } finally {
        sqlite.close();
    }
    const before = readFileSync(fixture.databasePath);
    const result = fixture.initialize();
    assert.equal(result.status, 1);
    assert.match(result.stderr, /already exists/);
    assert.ok(readFileSync(fixture.databasePath).equals(before), "Legacy database bytes changed");
    assert.ok(!existsSync(fixture.uploadRoot));
});

test("refuses a leftover SQLite sidecar without creating a database", (t) => {
    const fixture = setup(t);
    const sidecar = fixture.databasePath + "-wal";
    writeFileSync(sidecar, "synthetic sidecar");
    const result = fixture.initialize();
    assert.equal(result.status, 1);
    assert.match(result.stderr, /already exists/);
    assert.equal(readFileSync(sidecar, "utf8"), "synthetic sidecar");
    assert.ok(!existsSync(fixture.databasePath));
    assert.ok(!existsSync(fixture.uploadRoot));
});

test("does not publish a partial database if the upload directory cannot be created", (t) => {
    const fixture = setup(t);
    writeFileSync(fixture.uploadRoot, "synthetic upload-path collision");
    const result = fixture.initialize();
    assert.equal(result.status, 1);
    assert.ok(!existsSync(fixture.databasePath));
    assert.deepEqual(readdirSync(fixture.directory), [path.basename(fixture.uploadRoot)]);
});
