import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import Module from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import Database from "better-sqlite3";
import { applyPublicMigrations } from "../scripts/db-migrations";
import { providerManifestFileName, writeManagedManifest } from "../src/lib/local-provider-identity";

const directory = mkdtempSync(path.join(tmpdir(), "ckayfol-storage-test-"));
const uploads = path.join(directory, "uploads");
const now = "2026-01-01T00:00:00.000Z";
let fixture: Database.Database;
let storage: typeof import("../src/lib/server/attachment-storage");
let deletion: typeof import("../src/lib/server/delete-attachment");
let upload: typeof import("../src/app/api/attachments/upload/route");
let files: typeof import("../src/app/api/files/[id]/route");
let metadata: typeof import("../src/app/api/attachments/[id]/route");
let tasks: typeof import("../src/app/tasks/actions");
let client: typeof import("../src/db/client");

before(async () => {
    process.env.DATABASE_URL = path.join(directory, "test.sqlite");
    process.env.UPLOAD_DIR = uploads;
    mkdirSync(uploads);
    const identity = writeManagedManifest(uploads);
    fixture = new Database(process.env.DATABASE_URL);
    applyPublicMigrations(fixture);
    fixture.prepare(
        "INSERT INTO storage_providers (id, provider_key, name, provider_type, role, config_json, created_at, updated_at) VALUES (1, 'local-upload-storage', 'Local', 'local_folder', 'primary', ?, ?, ?)"
    ).run(JSON.stringify({ rootPath: uploads, managed: true, identity }), now, now);

    // Next substitutes this marker when compiling server modules.
    const loader = Module as unknown as { _resolveFilename: (name: string, ...args: unknown[]) => string };
    const resolve = loader._resolveFilename;
    const marker = require.resolve("next/dist/compiled/server-only/empty");
    loader._resolveFilename = function (name, ...args) {
        return resolve.call(this, name === "server-only" ? marker : name, ...args);
    };
    try {
        storage = await import("../src/lib/server/attachment-storage");
        deletion = await import("../src/lib/server/delete-attachment");
        upload = await import("../src/app/api/attachments/upload/route");
        files = await import("../src/app/api/files/[id]/route");
        metadata = await import("../src/app/api/attachments/[id]/route");
        tasks = await import("../src/app/tasks/actions");
        client = await import("../src/db/client");
    } finally {
        loader._resolveFilename = resolve;
    }
});

after(() => {
    client?.db.$client.close();
    fixture?.close();
    rmSync(directory, { recursive: true, force: true });
});

function task(title: string, doc = '{"type":"doc","content":[]}'): number {
    return Number(fixture.prepare(
        "INSERT INTO tasks (title, description_content_json, created_at, updated_at) VALUES (?, ?, ?, ?)"
    ).run(title, doc, now, now).lastInsertRowid);
}

function attachment(taskId: number, fileName: string, legacyPath: string | null = null): number {
    return Number(fixture.prepare(
        "INSERT INTO attachments (task_id, file_name, file_path, mime_type, size_bytes, type, created_at, updated_at) VALUES (?, ?, ?, 'text/plain', 7, 'attachment', ?, ?)"
    ).run(taskId, fileName, legacyPath, now, now).lastInsertRowid);
}

function provider(key: string, root: string): number {
    return Number(fixture.prepare(
        "INSERT INTO storage_providers (provider_key, name, provider_type, role, config_json, created_at, updated_at) VALUES (?, ?, 'local_folder', 'backup', ?, ?, ?)"
    ).run(key, key, JSON.stringify({ rootPath: root, detachable: true }), now, now).lastInsertRowid);
}

function manifest(root: string, providerKey: string) {
    mkdirSync(root, { recursive: true });
    writeFileSync(path.join(root, ".ckayfol-storage-provider.json"), JSON.stringify({ schemaVersion: 1, providerKey, name: providerKey, createdAt: now }));
}

function object(id: number, providerId: number, fileName: string, active = true) {
    fixture.prepare(
        "INSERT INTO attachment_storage_objects (attachment_id, provider_id, object_role, status, active, object_path, file_name, mime_type, size_bytes, created_at, updated_at) VALUES (?, ?, 'original', 'available', ?, ?, ?, 'text/plain', 7, ?, ?)"
    ).run(id, providerId, Number(active), fileName, fileName, now, now);
}

function download(id: number, headers?: HeadersInit) {
    return files.GET(new Request(`http://127.0.0.1/api/files/${id}`, { headers }), {
        params: Promise.resolve({ id: String(id) }),
    });
}

test("mismatched external identity cannot serve an attachment", async () => {
    const root = path.join(directory, "wrong-read");
    manifest(root, "other-provider");
    writeFileSync(path.join(root, "fixture.txt"), "unrelated");
    const id = attachment(task("wrong identity read"), "fixture.txt");
    object(id, provider("intended-read", root), "fixture.txt");
    const response = await download(id);
    assert.equal(response.status, 409);
    assert.equal((await response.json()).code, "PROVIDER_UNAVAILABLE");
});

test("mismatched external identity leaves the file and catalog entries intact", async () => {
    const root = path.join(directory, "wrong-delete");
    manifest(root, "other-provider");
    const file = path.join(root, "fixture.txt");
    writeFileSync(file, "unrelated");
    const id = attachment(task("wrong identity delete"), "fixture.txt");
    object(id, provider("intended-delete", root), "fixture.txt");
    await assert.rejects(deletion.deleteAttachmentEverywhere(id), /provider/i);
    assert.equal(readFileSync(file, "utf8"), "unrelated");
    assert.equal(fixture.prepare("SELECT count(*) FROM attachment_storage_objects WHERE attachment_id = ?").pluck().get(id), 1);
});

test("an offline preferred provider falls back to a verified copy", async () => {
    const root = path.join(directory, "offline-read");
    const local = path.join(uploads, "fallback.txt");
    writeFileSync(local, "fallback");
    const id = attachment(task("fallback"), "fallback.txt");
    object(id, provider("offline-read", root), "fallback.txt");
    object(id, 1, "fallback.txt", false);
    const response = await download(id, { Range: "bytes=0-3" });
    assert.equal(response.status, 206);
    assert.equal(response.headers.get("content-range"), "bytes 0-3/8");
    assert.equal(await response.text(), "fall");
});

test("an offline copy retains its catalog entries and can be removed after reconnection", async () => {
    const root = path.join(directory, "offline-delete");
    const id = attachment(task("offline delete"), "fixture.txt");
    object(id, provider("offline-delete", root), "fixture.txt");
    const local = path.join(uploads, "offline-secondary.txt");
    writeFileSync(local, "another copy");
    object(id, 1, "offline-secondary.txt", false);
    await assert.rejects(deletion.deleteAttachmentEverywhere(id), /provider/i);
    assert.equal(fixture.prepare("SELECT count(*) FROM attachment_storage_objects WHERE attachment_id = ?").pluck().get(id), 2);
    assert.ok(existsSync(local));
    manifest(root, "offline-delete");
    const file = path.join(root, "fixture.txt");
    writeFileSync(file, "managed");
    await deletion.deleteAttachmentEverywhere(id);
    assert.ok(!existsSync(file));
    assert.ok(!existsSync(local));
    assert.equal(fixture.prepare("SELECT count(*) FROM attachments WHERE id = ?").pluck().get(id), 0);
});

test("deleting a logical attachment cannot unlink a physical file shared by another", async () => {
    const name = "shared.txt";
    const file = path.join(uploads, name);
    writeFileSync(file, "shared");
    const first = attachment(task("first shared"), name, file);
    const second = attachment(task("second shared"), name, file);
    object(first, 1, name);
    object(second, 1, name);
    await deletion.deleteAttachmentEverywhere(first);
    assert.equal(readFileSync(file, "utf8"), "shared");
    assert.equal(await (await download(second)).text(), "shared");
    await deletion.deleteAttachmentEverywhere(second);
    assert.ok(!existsSync(file));
});

test("a legacy path cannot bypass a managed provider with a mismatched identity", async () => {
    const file = path.join(uploads, "legacy-identity.txt");
    writeFileSync(file, "fixture");
    const id = attachment(task("managed identity"), "legacy-identity.txt", file);
    const manifestFile = path.join(uploads, providerManifestFileName);
    const previous = readFileSync(manifestFile);
    try {
        writeFileSync(manifestFile, JSON.stringify({ ...JSON.parse(String(previous)), identity: "another-database" }));
        const response = await download(id);
        assert.equal(response.status, 409);
        assert.equal((await response.json()).code, "PROVIDER_UNAVAILABLE");
        await assert.rejects(deletion.deleteAttachmentEverywhere(id), /identity/);
        assert.ok(existsSync(file));
    } finally {
        writeFileSync(manifestFile, previous);
    }
    assert.equal(await (await download(id)).text(), "fixture");
});

test("missing files on a verified root are distinguished from an unavailable provider", async () => {
    const id = attachment(task("missing object"), "missing-object.txt");
    object(id, 1, "missing-object.txt");
    const response = await download(id);
    assert.equal(response.status, 409);
    assert.equal((await response.json()).code, "LOCAL_COPY_MISSING");
});

test("provider copies cannot follow a directory link outside the verified root", async () => {
    const outside = path.join(directory, "outside");
    mkdirSync(outside);
    const file = path.join(outside, "fixture.txt");
    writeFileSync(file, "outside");
    symlinkSync(outside, path.join(uploads, "linked"), "junction");
    const id = attachment(task("linked object"), "fixture.txt");
    object(id, 1, "linked/fixture.txt");
    assert.equal((await download(id)).status, 409);
    await assert.rejects(deletion.deleteAttachmentEverywhere(id), /under its provider/);
    assert.equal(readFileSync(file, "utf8"), "outside");
});

test("temporary cleanup cannot remove a file just saved in its owner's document", async () => {
    const taskId = task("saved inline document");
    const file = path.join(uploads, "saved-inline.txt");
    writeFileSync(file, "saved");
    const id = attachment(taskId, "saved-inline.txt");
    object(id, 1, "saved-inline.txt");
    fixture.prepare("UPDATE tasks SET description_content_json = ? WHERE id = ?").run(
        JSON.stringify({ type: "doc", content: [{ type: "ckayfolAttachment", attrs: { id } }] }), taskId
    );
    const response = await metadata.DELETE(
        new Request(`http://127.0.0.1/api/attachments/${id}?unreferenced=1`, { method: "DELETE" }),
        { params: Promise.resolve({ id: String(id) }) }
    );
    assert.equal(response.status, 409);
    assert.equal(readFileSync(file, "utf8"), "saved");
});

test("a failed pending deletion retains its rows and can be retried", async () => {
    const taskId = task("retry deletion");
    const file = path.join(uploads, "retry.txt");
    writeFileSync(file, "retry");
    const id = attachment(taskId, "retry.txt");
    object(id, 1, "retry.txt");
    fixture.exec(`CREATE TRIGGER fail_attachment_deletion BEFORE DELETE ON attachments WHEN OLD.id = ${id} BEGIN SELECT RAISE(ABORT, 'synthetic deletion failure'); END`);
    await assert.rejects(deletion.deleteAttachmentEverywhere(id), /synthetic deletion failure/);
    assert.ok(existsSync(file));
    assert.equal(fixture.prepare("SELECT count(*) FROM attachment_processing_jobs WHERE attachment_id = ? AND status = 'pending'").pluck().get(id), 1);
    fixture.exec("DROP TRIGGER fail_attachment_deletion");
    await deletion.deleteAttachmentEverywhere(id);
    assert.ok(!existsSync(file));
    assert.equal(fixture.prepare("SELECT count(*) FROM attachment_processing_jobs WHERE attachment_id = ?").pluck().get(id), 0);
});

test("a new verified upload recovers an interrupted file write without touching live copies", async () => {
    const taskId = task("recover interrupted write");
    const token = "43bac3d1-146c-4fec-9362-dca200b40531";
    const liveToken = "45bac3d1-146c-4fec-9362-dca200b40532";
    const name = `task-${taskId}-1-${token}-recovered.txt`;
    const liveName = `task-${taskId}-1-${liveToken}-live.txt`;
    const file = path.join(uploads, name);
    const liveFile = path.join(uploads, liveName);
    writeFileSync(file, "unpublished");
    writeFileSync(liveFile, "still published");
    const live = attachment(taskId, liveName, liveFile);
    object(live, 1, liveName);
    fixture.prepare("INSERT INTO settings (key, value_json, updated_at) VALUES (?, ?, ?)").run(
        "internal:attachment-write:" + token, JSON.stringify({ providerId: 1, objectPath: name }), now
    );
    fixture.prepare("INSERT INTO settings (key, value_json, updated_at) VALUES (?, ?, ?)").run(
        "internal:attachment-write:" + liveToken, JSON.stringify({ providerId: 1, objectPath: liveName }), now
    );
    const result = await storage.createLocalAttachment({
        taskId, source: "manual", description: "", now,
        file: new File(["published"], "fresh.txt", { type: "text/plain" }),
    });
    assert.ok(!existsSync(file));
    assert.equal(readFileSync(liveFile, "utf8"), "still published");
    assert.equal(fixture.prepare("SELECT count(*) FROM settings WHERE key LIKE 'internal:attachment-write:%'").pluck().get(), 0);
    assert.equal(await (await download(result.id)).text(), "published");
});

test("replacement commits catalog and task updates together while retaining old object IDs", async () => {
    const taskId = task("replace an attachment");
    const name = "replace-original.txt";
    const original = path.join(uploads, name);
    writeFileSync(original, "original");
    const attachmentId = attachment(taskId, name, original);
    object(attachmentId, 1, name);
    const objectId = fixture.prepare("SELECT id FROM attachment_storage_objects WHERE attachment_id = ?").pluck().get(attachmentId);
    fixture.prepare(
        "INSERT INTO attachment_processing_jobs (attachment_id, provider_id, storage_object_id, job_type, created_at, updated_at) VALUES (?, 1, ?, 'verify_storage', ?, ?)"
    ).run(attachmentId, objectId, now, now);
    fixture.exec(`CREATE TRIGGER fail_replacement BEFORE UPDATE ON tasks WHEN OLD.id = ${taskId} BEGIN SELECT RAISE(ABORT, 'synthetic replacement failure'); END`);
    const replacement = {
        attachmentId, expectedTaskId: taskId, now,
        file: new File(["new content"], "replacement.txt", { type: "text/plain" }),
    };
    await assert.rejects(storage.replaceAttachmentWithLocalFile(replacement), /synthetic replacement failure/);
    assert.equal(await (await download(attachmentId)).text(), "original");
    assert.ok(!readdirSync(uploads, { recursive: true }).some((file) => String(file).endsWith("-replacement.txt")));
    fixture.exec("DROP TRIGGER fail_replacement");
    await storage.replaceAttachmentWithLocalFile(replacement);
    assert.equal(await (await download(attachmentId)).text(), "new content");
    assert.equal(fixture.prepare("SELECT status FROM attachment_storage_objects WHERE id = ?").pluck().get(objectId), "superseded");
    assert.equal(fixture.prepare("SELECT storage_object_id FROM attachment_processing_jobs WHERE attachment_id = ?").pluck().get(attachmentId), objectId);
    assert.ok(existsSync(original));
});

test("a rich-text reference in another task protects the attachment", async () => {
    const name = "cross-task.txt";
    const file = path.join(uploads, name);
    writeFileSync(file, "reference");
    const id = attachment(task("owner"), name);
    object(id, 1, name);
    task("reference owner", JSON.stringify({ type: "doc", content: [{ type: "ckayfolAttachment", attrs: { id } }] }));
    await assert.rejects(deletion.deleteAttachmentEverywhere(id), /referenc/i);
    assert.equal(readFileSync(file, "utf8"), "reference");
    assert.equal(fixture.prepare("SELECT count(*) FROM attachments WHERE id = ?").pluck().get(id), 1);
});

test("attachment upload rolls back its file and catalog when touching the task fails", async () => {
    const taskId = task("upload failure");
    fixture.exec(`CREATE TRIGGER reject_upload_task BEFORE UPDATE OF updated_at ON tasks WHEN OLD.id = ${taskId} BEGIN SELECT RAISE(ABORT, 'synthetic upload failure'); END`);
    const data = new FormData();
    data.append("taskId", String(taskId));
    data.append("file", new File(["synthetic"], "upload.txt", { type: "text/plain" }));
    try {
        const result = await upload.POST(new Request("http://127.0.0.1/api/attachments/upload", { method: "POST", body: data }));
        assert.ok(result.status >= 400);
    } catch (error) {
        assert.match(String(error), /synthetic upload failure/);
    }
    assert.equal(fixture.prepare("SELECT count(*) FROM attachments WHERE task_id = ?").pluck().get(taskId), 0);
    assert.ok(!readdirSync(uploads, { recursive: true }).some((name) => String(name).endsWith("upload.txt")));
});

test("task summary and tag membership roll back together on failure", async () => {
    const taskId = task("tag update failure");
    const tag = fixture.prepare("INSERT INTO tags (name, created_at, updated_at) VALUES ('existing tag', ?, ?)").run(now, now);
    fixture.prepare("INSERT INTO task_tags (task_id, tag_id) VALUES (?, ?)").run(taskId, tag.lastInsertRowid);
    fixture.exec(`CREATE TRIGGER reject_task_tag BEFORE INSERT ON task_tags WHEN NEW.task_id = ${taskId} BEGIN SELECT RAISE(ABORT, 'synthetic tag failure'); END`);
    const data = new FormData();
    data.append("status", "done");
    data.append("priority", "urgent");
    data.append("tagNames", "new tag");
    await assert.rejects(tasks.updateTaskSummary(taskId, data), /synthetic tag failure/);
    assert.deepEqual(fixture.prepare("SELECT status, priority FROM tasks WHERE id = ?").get(taskId), { status: "todo", priority: "normal" });
    assert.equal(fixture.prepare("SELECT tag_id FROM task_tags WHERE task_id = ?").pluck().get(taskId), Number(tag.lastInsertRowid));
    assert.equal(fixture.prepare("SELECT count(*) FROM tags WHERE name = 'new tag'").pluck().get(), 0);
});
