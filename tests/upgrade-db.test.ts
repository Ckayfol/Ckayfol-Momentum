import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test, type TestContext } from "node:test";
import { pathToFileURL } from "node:url";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { applyPublicMigrations } from "../scripts/db-migrations";
import { LOCAL_UPLOAD_PROVIDER_KEY } from "../src/lib/files";
import { readProviderManifest } from "../src/lib/local-provider-identity";

const root = path.resolve(__dirname, "..");
const command = path.join(root, "scripts/upgrade-db.ts");
const loader = pathToFileURL(require.resolve("tsx")).href;
const time = "2025-02-03T10:00:00.000Z";
const updated = "2025-02-04T10:00:00.000Z";
const markdown = "Evidence ![diagram](attachment:19?w=600) and note.";
const baselineSql = readFileSync(path.join(root, "src/db/migrations/0000_baseline.sql"), "utf8");

const earlySchema = `
CREATE TABLE requirements (id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, title TEXT NOT NULL, description_markdown TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'active', created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE TABLE settings (key TEXT PRIMARY KEY NOT NULL, value_json TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE TABLE tasks (id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, requirement_id INTEGER REFERENCES requirements(id) ON DELETE SET NULL, title TEXT NOT NULL, description_markdown TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'todo', priority TEXT NOT NULL DEFAULT 'normal', external_url TEXT, external_id TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE TABLE time_entries (id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE, date TEXT NOT NULL, duration_minutes INTEGER NOT NULL, billable INTEGER NOT NULL DEFAULT 1, description TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE TABLE comments (id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE, body_markdown TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE TABLE attachments (id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE, file_name TEXT NOT NULL, file_path TEXT NOT NULL, mime_type TEXT NOT NULL, size_bytes INTEGER NOT NULL, type TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL);
`;

test("rejects a legacy CHECK constraint that the public schema cannot preserve", (t) => {
    const fixture = setup(t);
    edit(fixture.source, (db) => {
        db.exec(earlySchema.replace("external_url TEXT", "external_url TEXT CHECK (length(external_url) > 0)"));
        seedEarly(db);
    });
    assertRejected(fixture, /unsupported.*check/i);
});

test("pins mapped storage roots to the former working directory when requested", (t) => {
    const fixture = setup(t);
    const previous = path.join(fixture.directory, "previous");
    mkdirSync(path.join(previous, "uploads"), { recursive: true });
    writeFileSync(path.join(previous, "uploads/diagram.png"), "synthetic");
    edit(fixture.source, (db) => {
        db.exec(earlySchema);
        seedEarly(db);
    });
    const result = fixture.upgrade("--output", fixture.output, "--upload-root", "uploads", "--legacy-cwd", previous);
    assert.equal(result.status, 0, result.stderr);
    edit(fixture.output, (db) => {
        const config = db.prepare("SELECT config_json FROM storage_providers").pluck().get();
        assert.equal(JSON.parse(String(config)).rootPath, path.join(previous, "uploads"));
        assert.equal(db.prepare("SELECT file_path FROM attachments").pluck().get(), "uploads/diagram.png");
        assert.equal(db.prepare("SELECT object_path FROM attachment_storage_objects").pluck().get(), "diagram.png");
    });
});

test("binding an upgraded local root requires the exact directory and preserves existing files", (t) => {
    const fixture = setup(t);
    const unrelated = path.join(fixture.directory, "unrelated");
    mkdirSync(unrelated);
    mkdirSync(fixture.upload);
    const file = path.join(fixture.upload, "diagram.png");
    writeFileSync(file, "synthetic");
    edit(fixture.source, (db) => {
        db.exec(earlySchema);
        seedEarly(db);
    });
    const result = fixture.upgrade("--output", fixture.output, "--upload-root", fixture.upload);
    assert.equal(result.status, 0, result.stderr);
    const command = path.join(root, "scripts/bind-upload-root.ts");
    const bind = (directory: string) => spawnSync(process.execPath, ["--import", loader, command, "--root", directory], {
        cwd: fixture.directory, env: { ...process.env, DATABASE_URL: fixture.output, UPLOAD_DIR: fixture.upload }, encoding: "utf8",
    });
    assert.equal(bind(unrelated).status, 1);
    assert.equal(readProviderManifest(unrelated), null);
    assert.equal(readProviderManifest(fixture.upload), null);
    const confirmed = bind(fixture.upload);
    assert.equal(confirmed.status, 0, confirmed.stderr);
    const identity = readProviderManifest(fixture.upload);
    assert.equal(identity?.providerKey, LOCAL_UPLOAD_PROVIDER_KEY);
    assert.match(identity?.identity ?? "", /^[0-9a-f-]{36}$/);
    assert.equal(bind(fixture.upload).status, 0);
    assert.deepEqual(readProviderManifest(fixture.upload), identity);
    assert.equal(readFileSync(file, "utf8"), "synthetic");
});

function setup(t: TestContext) {
    const directory = mkdtempSync(path.join(tmpdir(), "ckayfol-legacy-test-"));
    t.after(() => rmSync(directory, { recursive: true, force: true }));
    const source = path.join(directory, "legacy.sqlite");
    const output = path.join(directory, "new.sqlite");
    const upload = path.join(directory, "uploads");

    function upgrade(...args: string[]) {
        const result = spawnSync(process.execPath, ["--import", loader, command, "--source", source, ...args], {
            cwd: directory,
            encoding: "utf8",
            env: { ...process.env, DATABASE_URL: source, UPLOAD_DIR: upload },
            timeout: 30_000,
        });
        assert.ifError(result.error);
        return result;
    }

    return { directory, source, output, upload, upgrade };
}

function edit(file: string, action: (db: Database.Database) => void) {
    const db = new Database(file);
    try {
        db.pragma("foreign_keys = ON");
        action(db);
    } finally {
        db.close();
    }
}

function seedEarly(db: Database.Database) {
    db.prepare("INSERT INTO requirements (id, title, created_at, updated_at) VALUES (5, 'Fixture requirement', ?, ?)").run(time, updated);
    db.prepare("INSERT INTO tasks (id, requirement_id, title, description_markdown, created_at, updated_at) VALUES (12, 5, 'Fixture task', ?, ?, ?)").run(markdown, time, updated);
    db.prepare("INSERT INTO tasks (id, title, created_at, updated_at) VALUES (80, 'Deleted task', ?, ?)").run(time, updated);
    db.prepare("DELETE FROM tasks WHERE id = 80").run();
    db.prepare("INSERT INTO time_entries (id, task_id, date, duration_minutes, billable, description, created_at, updated_at) VALUES (20, 12, '2025-02-03', 31, 0, 'Fixture time', ?, ?)").run(time, updated);
    db.prepare("INSERT INTO comments (id, task_id, body_markdown, created_at, updated_at) VALUES (15, 12, ?, ?, ?)").run(markdown, time, updated);
    db.prepare("INSERT INTO attachments (id, task_id, file_name, file_path, mime_type, size_bytes, type, created_at) VALUES (19, 12, 'diagram.png', 'uploads/diagram.png', 'image/png', 123, 'screenshot', ?)").run(time);
    db.prepare("INSERT INTO settings VALUES (?, ?, ?)").run("fixture", '{"enabled":true}', updated);
}

function assertUnchanged(source: string, bytes: Buffer) {
    assert.ok(readFileSync(source).equals(bytes), "Source database changed");
    for (const suffix of ["-wal", "-shm", "-journal"]) assert.ok(!existsSync(source + suffix));
}

function assertRejected(
    fixture: ReturnType<typeof setup>, reason: RegExp, ...args: string[]
) {
    const before = readFileSync(fixture.source);
    const result = fixture.upgrade("--output", fixture.output, "--upload-root", "uploads", ...args);
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, reason);
    assert.ok(!existsSync(fixture.output));
    assert.ok(!readdirSync(fixture.directory).some((name) => name.startsWith(".ckayfol-db-upgrade-")));
    assertUnchanged(fixture.source, before);
}

function syntheticArchive(directory: string, checkpoints = 1) {
    const archive = path.join(directory, "synthetic-migrations");
    mkdirSync(path.join(archive, "meta"), { recursive: true });
    const entries = [
        { idx: 0, version: "6", when: 1778503652620, tag: "fixture_base", breakpoints: true },
        { idx: 1, version: "6", when: 1778520057661, tag: "fixture_checkpoint", breakpoints: true },
    ].slice(0, checkpoints);
    writeFileSync(path.join(archive, "meta/_journal.json"), JSON.stringify({ version: "7", dialect: "sqlite", entries }));
    writeFileSync(path.join(archive, "fixture_base.sql"), earlySchema.trim().replaceAll(";\n", ";--> statement-breakpoint\n"));
    if (checkpoints > 1) writeFileSync(path.join(archive, "fixture_checkpoint.sql"), "SELECT 1;");
    return archive;
}

test("dry-run and upgrade preserve old rows and expose legacy attachment tokens through rich text", (t) => {
    const fixture = setup(t);
    edit(fixture.source, (db) => {
        db.exec(earlySchema);
        seedEarly(db);
        db.pragma("journal_mode = WAL");
    });
    const before = readFileSync(fixture.source);
    const dry = fixture.upgrade("--dry-run", "--upload-root", "uploads");
    assert.equal(dry.status, 0, dry.stderr);
    const preview = JSON.parse(dry.stdout);
    assert.equal(preview.mode, "dry-run");
    assert.equal(preview.journal, "absent");
    assert.equal(preview.sourceCounts.attachments, 1);
    assert.equal(preview.added.attachment_storage_objects, 1);
    assert.ok(!existsSync(fixture.output));
    assert.ok(!existsSync(fixture.upload));
    assertUnchanged(fixture.source, before);

    const run = fixture.upgrade("--output", fixture.output, "--upload-root", "uploads");
    assert.equal(run.status, 0, run.stderr);
    assert.deepEqual(JSON.parse(run.stdout).targetCounts, preview.targetCounts);
    assertUnchanged(fixture.source, before);
    assert.ok(!existsSync(fixture.upload));

    edit(fixture.output, (db) => {
        assert.deepEqual(db.pragma("foreign_key_check"), []);
        assert.equal(db.prepare("SELECT count(*) FROM __drizzle_migrations").pluck().get(), 1);
        const task = db.prepare("SELECT * FROM tasks WHERE id = 12").get() as Record<string, string | number>;
        assert.equal(task.requirement_id, 5);
        assert.equal(task.assigned_to, "Unassigned");
        assert.equal(task.created_at, time);
        assert.equal(task.updated_at, updated);
        assert.equal(task.description_markdown, markdown);
        const document = JSON.parse(task.description_content_json as string);
        assert.deepEqual(document.content[1].attrs, {
            id: 19, fileName: "diagram.png", mimeType: "image/png", width: 600,
        });
        assert.equal(db.prepare("SELECT body_markdown FROM comments WHERE id = 15").pluck().get(), markdown);
        assert.equal(db.prepare("SELECT body_content_json FROM comments WHERE id = 15").pluck().get(), task.description_content_json);
        assert.deepEqual(db.prepare("SELECT duration_hours_x100, billable FROM time_entries WHERE id = 20").get(), {
            duration_hours_x100: 52, billable: 0,
        });
        assert.equal(db.prepare("SELECT updated_at FROM attachments WHERE id = 19").pluck().get(), time);
        assert.deepEqual(db.prepare("SELECT attachment_id, object_path, status, active, last_verified_at FROM attachment_storage_objects").get(), {
            attachment_id: 19, object_path: "diagram.png", status: "stale", active: 0, last_verified_at: null,
        });
        assert.equal(db.prepare("SELECT seq FROM sqlite_sequence WHERE name = 'tasks'").pluck().get(), 80);
        assert.equal(db.prepare("SELECT value_json FROM settings WHERE key = 'fixture'").pluck().get(), '{"enabled":true}');
    });

    const outputBytes = readFileSync(fixture.output);
    const repeated = fixture.upgrade("--output", fixture.output, "--upload-root", "uploads");
    assert.equal(repeated.status, 1);
    assert.match(repeated.stderr, /already exists/);
    assertUnchanged(fixture.output, outputBytes);
});

test("detects a verified legacy journal behind a partially patched physical schema", (t) => {
    const fixture = setup(t);
    const archive = syntheticArchive(fixture.directory);
    edit(fixture.source, (db) => {
        migrate(drizzle(db), { migrationsFolder: archive });
        seedEarly(db);
        db.exec(`
            ALTER TABLE tasks ADD COLUMN parent_task_id INTEGER;
            ALTER TABLE tasks ADD COLUMN sort_order INTEGER NOT NULL DEFAULT 0;
            ALTER TABLE tasks ADD COLUMN project TEXT NOT NULL DEFAULT '';
            ALTER TABLE tasks ADD COLUMN assigned_to TEXT NOT NULL DEFAULT 'Fixture assignee';
            ALTER TABLE tasks ADD COLUMN description_content_json TEXT NOT NULL DEFAULT '{"type":"doc","content":[]}';
            CREATE INDEX idx_tasks_parent_sort_order ON tasks(parent_task_id, sort_order, created_at);
            ALTER TABLE time_entries ADD COLUMN duration_hours_x100 INTEGER NOT NULL DEFAULT 0;
            UPDATE time_entries SET duration_hours_x100 = 52;
            UPDATE tasks SET project = 'Fixture project' WHERE id = 12;
            INSERT INTO tasks (id, parent_task_id, sort_order, title, created_at, updated_at) VALUES (4, 12, 100, 'Child task', '2025-02-03', '2025-02-04');
            CREATE TABLE tags (id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, name TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
            CREATE TABLE task_tags (task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE, tag_id INTEGER NOT NULL REFERENCES tags(id) ON DELETE CASCADE, PRIMARY KEY (task_id, tag_id));
            INSERT INTO tags VALUES (7, 'Fixture tag', '2025-02-03', '2025-02-04');
            INSERT INTO task_tags VALUES (12, 7);
        `);
    });
    const abandoned = path.join(fixture.directory, ".ckayfol-db-upgrade-interrupted");
    mkdirSync(abandoned);
    writeFileSync(path.join(abandoned, "partial"), "synthetic interrupted staging");
    const before = readFileSync(fixture.source);
    const run = fixture.upgrade("--output", fixture.output, "--upload-root", "uploads", "--legacy-migrations", archive);
    assert.equal(run.status, 0, run.stderr);
    assert.match(JSON.parse(run.stdout).journal, /legacy-prefix:1.*checksums verified/);
    assert.equal(JSON.parse(run.stdout).added.projects, 1);
    assert.equal(readFileSync(path.join(abandoned, "partial"), "utf8"), "synthetic interrupted staging");
    assertUnchanged(fixture.source, before);
    edit(fixture.output, (db) => {
        assert.deepEqual(db.prepare("SELECT parent_task_id, sort_order, assigned_to FROM tasks WHERE id = 4").get(), {
            parent_task_id: 12, sort_order: 100, assigned_to: "Fixture assignee",
        });
        assert.equal(db.prepare("SELECT t.project FROM tasks t JOIN projects p ON p.id = t.project_id WHERE t.id = 12 AND p.name = t.project").pluck().get(), "Fixture project");
        assert.equal(JSON.parse(db.prepare("SELECT description_content_json FROM tasks WHERE id = 12").pluck().get() as string).content[1].attrs.id, 19);
        assert.deepEqual(db.prepare("SELECT * FROM task_tags").all(), [{ task_id: 12, tag_id: 7 }]);
    });
});

test("copies existing provider, object, job and assignment records without reinterpreting them", (t) => {
    const fixture = setup(t);
    edit(fixture.source, (db) => {
        db.exec(baselineSql);
        db.prepare("INSERT INTO tasks (id, title, assigned_to, created_at, updated_at) VALUES (32, 'Modern fixture', '', ?, ?)").run(time, updated);
        db.prepare("INSERT INTO attachments (id, task_id, file_name, mime_type, size_bytes, type, created_at, updated_at) VALUES (54, 32, 'fixture.txt', 'text/plain', 33, 'attachment', ?, ?)").run(time, updated);
        const provider = db.prepare("INSERT INTO storage_providers (id, provider_key, name, provider_type, role, enabled, priority, config_json, created_at, updated_at) VALUES (?, ?, 'Fixture provider', 'local_folder', ?, 1, 1, ?, ?, ?)");
        provider.run(68, "local-upload-storage", "primary", '{"rootPath":"uploads","managed":true}', time, updated);
        provider.run(95, "external-fixture", "backup", '{"rootPath":"offline-fixture","detachable":true}', time, updated);
        db.prepare("INSERT INTO attachment_storage_objects (id, attachment_id, provider_id, object_role, status, active, object_path, file_name, mime_type, size_bytes, created_at, updated_at) VALUES (106, 54, 95, 'backup_copy', 'available', 0, 'fixture.txt', 'fixture.txt', 'text/plain', 33, ?, ?)").run(time, updated);
        db.prepare("INSERT INTO attachment_processing_jobs (id, attachment_id, provider_id, storage_object_id, job_type, status, created_at, updated_at) VALUES (124, 54, 95, 106, 'verify_storage', 'done', ?, ?)").run(time, updated);
        const json = '{ "type":"doc", "content":[{"type":"ckayfolAttachment","attrs":{"id":54}}] }';
        db.prepare("UPDATE tasks SET description_content_json = ? WHERE id = 32").run(json);
    });
    const before = readFileSync(fixture.source);
    const run = fixture.upgrade("--output", fixture.output);
    assert.equal(run.status, 0, run.stderr);
    assert.equal(JSON.parse(run.stdout).added.storage_providers, 0);
    assert.equal(JSON.parse(run.stdout).added.attachment_storage_objects, 0);
    assertUnchanged(fixture.source, before);
    const snapshot = (file: string) => {
        const db = new Database(file, { readonly: true, fileMustExist: true });
        try {
            return ["tasks", "attachments", "storage_providers", "attachment_storage_objects", "attachment_processing_jobs"]
                .map((table) => db.prepare("SELECT * FROM " + table + " ORDER BY id").all());
        } finally {
            db.close();
        }
    };
    assert.deepEqual(snapshot(fixture.output), snapshot(fixture.source));
    assert.ok(!existsSync(path.join(fixture.directory, "offline-fixture")));
    assert.ok(!existsSync(fixture.upload));
});

test("rejects ambiguous or interrupted legacy states without publishing a target", async (t) => {
    const cases = [
        { sql: "CREATE TABLE __new_time_entries (id INTEGER PRIMARY KEY)", reason: /Unexpected table/ },
        { sql: "ALTER TABLE tasks ADD COLUMN parent_task_id INTEGER; UPDATE tasks SET parent_task_id = 404", reason: /invalid foreign key/ },
        { sql: "ALTER TABLE tasks ADD COLUMN parent_task_id INTEGER; UPDATE tasks SET parent_task_id = id", reason: /hierarchy contains a cycle/ },
        { sql: "ALTER TABLE time_entries ADD COLUMN duration_hours_x100 INTEGER NOT NULL DEFAULT 0", reason: /time durations disagree/ },
        { sql: "UPDATE tasks SET description_markdown = '[missing](attachment:999)'", reason: /missing or unsupported attachment/ },
        { sql: "UPDATE attachments SET file_path = 'somewhere-else/diagram.png'", reason: /outside the built-in upload root/ },
        { sql: "ALTER TABLE tasks ADD COLUMN unknown_field TEXT", reason: /Unexpected column/ },
    ];
    for (const { sql, reason } of cases) {
        await t.test(reason.source, (subtest) => {
            const fixture = setup(subtest);
            edit(fixture.source, (db) => {
                db.exec(earlySchema);
                seedEarly(db);
                db.exec(sql);
            });
            assertRejected(fixture, reason);
        });
    }
});

test("rejects a journal ahead of the physical schema and invalid optional archive checksums", (t) => {
    const fixture = setup(t);
    const archive = syntheticArchive(fixture.directory, 2);
    edit(fixture.source, (db) => migrate(drizzle(db), { migrationsFolder: archive }));
    assertRejected(fixture, /Journal checkpoint conflicts/, "--legacy-migrations", archive);

    edit(fixture.source, (db) => {
        db.exec(`
            ALTER TABLE tasks ADD COLUMN description_content_json TEXT NOT NULL DEFAULT '{"type":"doc","content":[]}';
            ALTER TABLE comments ADD COLUMN body_content_json TEXT NOT NULL DEFAULT '{"type":"doc","content":[]}';
        `);
    });
    writeFileSync(path.join(archive, "fixture_checkpoint.sql"), "SELECT 2;");
    assertRejected(fixture, /checksums do not match/, "--legacy-migrations", archive);
});

test("rejects a source sidecar and a database with the public baseline journal", (t) => {
    const fixture = setup(t);
    edit(fixture.source, (db) => { applyPublicMigrations(db); });
    const before = readFileSync(fixture.source);
    const lock = fixture.source + "-wal";
    writeFileSync(lock, "synthetic sidecar");
    const result = fixture.upgrade("--output", fixture.output);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Source has SQLite sidecars/);
    assert.equal(readFileSync(lock, "utf8"), "synthetic sidecar");
    rmSync(lock);
    assertUnchanged(fixture.source, before);
    assertRejected(fixture, /already has a public migration/);
});

test("application database client opens an existing legacy file without applying the baseline", (t) => {
    const fixture = setup(t);
    edit(fixture.source, (db) => { db.exec(earlySchema); seedEarly(db); });
    const before = readFileSync(fixture.source);
    const client = path.join(root, "src/db/client.ts");
    const result = spawnSync(process.execPath, ["--import", loader, "-e", "require(" + JSON.stringify(client) + ")"], {
        cwd: fixture.directory,
        env: { ...process.env, DATABASE_URL: fixture.source, UPLOAD_DIR: fixture.upload },
        encoding: "utf8",
        timeout: 30_000,
    });
    assert.ifError(result.error);
    assert.equal(result.status, 0, result.stderr);
    assertUnchanged(fixture.source, before);
});
