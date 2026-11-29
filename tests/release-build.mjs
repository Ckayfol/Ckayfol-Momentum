import assert from "node:assert/strict";
import { once } from "node:events";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { after, before, test } from "node:test";
import Database from "better-sqlite3";

const require = createRequire(import.meta.url);
const root = process.cwd();
const marker = "CKAYFOL_SYNTHETIC_BUILD_FIXTURE";
const newMarker = "CKAYFOL_SYNTHETIC_RUNTIME_FIXTURE";
const next = require.resolve("next/dist/bin/next");
let directory;
let env;
let server;
let origin;

function run(...args) {
    const result = spawnSync(process.execPath, args, { cwd: root, env, encoding: "utf8", timeout: 150_000 });
    assert.ifError(result.error);
    assert.equal(result.status, 0, result.stdout + result.stderr);
    return result.stdout + result.stderr;
}

function insert(title) {
    const db = new Database(env.DATABASE_URL, { fileMustExist: true });
    try {
        db.prepare("INSERT INTO tasks (title, created_at, updated_at) VALUES (?, ?, ?)")
            .run(title, "2026-01-01T10:00:00.000Z", "2026-01-01T10:00:00.000Z");
    } finally {
        db.close();
    }
}

before(async () => {
    assert.ok(!existsSync(path.join(root, ".git")), "Run this test in a clean source copy.");
    assert.deepEqual(readdirSync(root).filter((name) => name.startsWith(".env") && name !== ".env.example"), []);
    directory = mkdtempSync(path.join(tmpdir(), "ckayfol-production-test-"));
    env = {
        ...process.env,
        DATABASE_URL: path.join(directory, "synthetic.sqlite"),
        UPLOAD_DIR: path.join(directory, "uploads"),
        NEXT_TELEMETRY_DISABLED: "1",
    };
    run("--import", "tsx", "scripts/init-db.ts");
    insert(marker);
    run(next, "build");
    insert(newMarker);
    const listener = createServer();
    listener.listen(0, "127.0.0.1");
    await once(listener, "listening");
    const { port } = listener.address();
    await new Promise((resolve) => listener.close(resolve));
    origin = `http://127.0.0.1:${port}`;
    const [, ...start] = require(path.join(root, "package.json")).scripts.start.split(/\s+/);
    assert.deepEqual(start, ["start", "--hostname", "127.0.0.1"]);
    server = spawn(process.execPath, [next, ...start, "--port", String(port)], {
        cwd: root, env, stdio: ["ignore", "pipe", "pipe"],
    });
    await new Promise((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error("Next did not start")), 15_000);
        server.once("error", (error) => { clearTimeout(timeout); reject(error); });
        server.once("exit", (code) => { clearTimeout(timeout); reject(new Error(`Next stopped (${code})`)); });
        server.stderr.pipe(process.stderr);
        server.stdout.on("data", (chunk) => {
            if (String(chunk).includes("Ready")) {
                clearTimeout(timeout);
                resolve();
            }
        });
    });
});

after(async () => {
    if (server && server.exitCode === null && server.signalCode === null) {
        const exited = once(server, "exit");
        server.kill();
        await exited;
    }
    if (directory) rmSync(directory, { recursive: true, force: true });
});

test("Next production artifacts do not contain task data", () => {
    const app = path.join(root, ".next", "server", "app");
    for (const file of readdirSync(app, { recursive: true })) {
        if (/\.(html|rsc)$/.test(file)) assert.ok(!readFileSync(path.join(app, file)).includes(marker), file);
    }
});

test("production task pages include database writes made after the build", async () => {
    for (const route of ["/tasks", "/dashboard"]) {
        const response = await fetch(origin + route);
        assert.equal(response.status, 200);
        assert.match(await response.text(), new RegExp(newMarker), route);
    }
});

test("navigation contains no links to unfinished routes", async () => {
    const response = await fetch(origin + "/tasks");
    assert.equal(response.status, 200);
    const html = await response.text();
    for (const route of ["requirements", "time", "timesheet"]) {
        assert.ok(!html.includes(`href="/${route}"`), route);
    }
});

test("production can render a task and upload and stream a verified attachment", async () => {
    const detail = await fetch(origin + "/tasks/2");
    assert.equal(detail.status, 200);
    assert.ok((await detail.text()).includes(newMarker));

    const data = new FormData();
    data.set("taskId", "2");
    data.set("file", new File(["synthetic contents"], "fixture.txt", { type: "text/plain" }));
    const uploaded = await fetch(origin + "/api/attachments/upload", { method: "POST", body: data });
    assert.equal(uploaded.status, 200);
    const { attachment } = await uploaded.json();
    const download = await fetch(origin + "/api/files/" + attachment.id);
    assert.equal(download.status, 200);
    assert.equal(await download.text(), "synthetic contents");
});
