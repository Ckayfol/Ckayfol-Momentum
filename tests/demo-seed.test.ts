import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test, type TestContext } from "node:test";
import { pathToFileURL } from "node:url";
import Database from "better-sqlite3";
import { readProviderManifest } from "../src/lib/local-provider-identity";

const script = path.resolve(__dirname, "../scripts/seed-demo.ts");
const loader = pathToFileURL(require.resolve("tsx")).href;

function setup(t: TestContext) {
    const root = mkdtempSync(path.join(tmpdir(), "ckayfol-demo-test-"));
    t.after(() => rmSync(root, { recursive: true, force: true }));
    const envDatabase = path.join(root, "unrelated.sqlite");
    const envUploads = path.join(root, "unrelated-uploads");
    const db = new Database(envDatabase);
    db.exec("CREATE TABLE fixture (name TEXT); INSERT INTO fixture VALUES ('unrelated fixture');");
    db.close();
    mkdirSync(envUploads);
    const original = readFileSync(envDatabase);
    function run(dir: string, date = "2026-05-20") {
        const result = spawnSync(process.execPath, ["--import", loader, script, "--dir", dir, "--date", date], {
            cwd: root,
            env: { ...process.env, DATABASE_URL: envDatabase, UPLOAD_DIR: envUploads },
            encoding: "utf8",
            timeout: 30_000,
        });
        assert.ifError(result.error);
        assert.deepEqual(readFileSync(envDatabase), original);
        assert.deepEqual(readdirSync(envUploads), []);
        return result;
    }
    return { root, run };
}

test("demo seed creates deterministic fictional records in its own database", (t) => {
    const fixture = setup(t);
    const tables = ["clients", "projects", "subprojects", "tasks", "tags", "task_tags", "comments", "time_entries"];
    function snapshot(name: string) {
        const directory = path.join(fixture.root, name);
        const result = fixture.run(directory);
        assert.equal(result.status, 0, result.stderr);
        const db = new Database(path.join(directory, "demo.sqlite"), { readonly: true, fileMustExist: true });
        try {
            assert.equal(db.pragma("integrity_check", { simple: true }), "ok");
            assert.deepEqual(db.pragma("foreign_key_check"), []);
            assert.equal(db.prepare("SELECT COUNT(*) FROM tasks WHERE parent_task_id = 1").pluck().get(), 3);
            assert.equal(db.prepare("SELECT SUM(duration_hours_x100) FROM time_entries WHERE date = '2026-05-20'").pluck().get(), 625);
            const config = JSON.parse(String(db.prepare("SELECT config_json FROM storage_providers").pluck().get()));
            assert.equal(config.rootPath, path.join(directory, "uploads"));
            assert.equal(config.identity, readProviderManifest(config.rootPath)?.identity);
            return tables.map((name) => db.prepare("SELECT * FROM " + name + " ORDER BY rowid").all());
        } finally {
            db.close();
        }
    }
    const first = snapshot("first");
    assert.deepEqual(first.map((rows) => rows.length), [3, 3, 4, 9, 6, 17, 6, 10]);
    assert.deepEqual(snapshot("second"), first);
});

test("demo seed refuses a directory containing a database, a directory alias, and an already seeded target", (t) => {
    const fixture = setup(t);
    const existing = path.join(fixture.root, "existing");
    mkdirSync(existing);
    const file = path.join(existing, "demo.sqlite");
    const db = new Database(file);
    db.exec("CREATE TABLE fixture (note TEXT); INSERT INTO fixture VALUES ('preserve this database');");
    db.close();
    const old = readFileSync(file);
    writeFileSync(file + "-wal", "synthetic sidecar");
    const alias = path.join(fixture.root, "alias");
    symlinkSync(existing, alias, "junction");
    for (const directory of [existing, alias]) {
        const refusal = fixture.run(directory);
        assert.equal(refusal.status, 1);
        assert.match(refusal.stderr, /already exists/);
        assert.deepEqual(readFileSync(file), old);
        assert.equal(readFileSync(file + "-wal", "utf8"), "synthetic sidecar");
    }
    const seeded = path.join(fixture.root, "seeded");
    const created = fixture.run(seeded);
    assert.equal(created.status, 0, created.stderr);
    const saved = readFileSync(path.join(seeded, "demo.sqlite"));
    assert.equal(fixture.run(seeded).status, 1);
    assert.deepEqual(readFileSync(path.join(seeded, "demo.sqlite")), saved);
});

test("invalid demo dates do not create the requested directory", (t) => {
    const fixture = setup(t);
    const directory = path.join(fixture.root, "invalid");
    const result = fixture.run(directory, "2026-02-31");
    assert.equal(result.status, 1);
    assert.match(result.stderr, /valid UTC date/);
    assert.ok(!existsSync(directory));
});
