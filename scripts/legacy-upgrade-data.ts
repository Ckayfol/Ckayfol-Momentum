import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import type Database from "better-sqlite3";
import { LOCAL_UPLOAD_PROVIDER_KEY } from "../src/lib/files";
import { providerObjectPath } from "../src/lib/local-provider-identity";
import { checkIntegrity, quote, UpgradeError, type LegacySchema } from "./legacy-upgrade-schema";

type Row = Record<string, string | bigint | null>;
type Attachment = { id: bigint; file_name: string; mime_type: string; file_path: string | null };
type Options = { uploadRoot?: string; legacyCwd: string; pinRelativeRoots?: boolean };

const order = [
    "requirements", "settings", "clients", "projects", "subprojects", "tags", "tasks", "time_entries",
    "comments", "attachments", "task_tags", "storage_providers", "attachment_storage_objects", "attachment_processing_jobs",
];
const zero = BigInt(0);
const one = BigInt(1);
const integerBoundary = BigInt("9223372036854775808");
const emptyEditorDocument = '{"type":"doc","content":[]}';

function convertMinutes(value: Row[string]) {
    if (typeof value !== "bigint") throw new UpgradeError("Legacy duration_minutes must be an integer.");
    const magnitude = value < zero ? -value : value;
    const rounded = (magnitude * BigInt(5) + one) / BigInt(3);
    const result = value < zero ? -rounded : rounded;
    if (result < -integerBoundary || result >= integerBoundary) {
        throw new UpgradeError("A legacy duration exceeds SQLite's integer range after conversion.");
    }
    return result;
}

function asObject(value: unknown): Record<string, unknown> | undefined {
    if (typeof value === "object" && value !== null && !Array.isArray(value)) {
        return value as Record<string, unknown>;
    }
}

function parseObject(value: unknown, message: string) {
    if (typeof value === "string") {
        try {
            const object = asObject(JSON.parse(value));
            if (object) return object;
        } catch {
            // Legacy JSON is opaque until its structure is verified.
        }
    }
    throw new UpgradeError(message);
}

function attachmentId(value: unknown) {
    if (typeof value === "number" && Number.isSafeInteger(value) && value > 0) return BigInt(value);
    if (typeof value === "string" && /^\d{1,19}$/.test(value) && BigInt(value) > zero) return BigInt(value);
    throw new UpgradeError("Rich-text content contains an invalid attachment ID.");
}

function checkRichText(value: Row[string], attachments: Map<bigint, Attachment>) {
    const message = "Invalid rich-text document in the source database.";
    const doc = parseObject(value, message);
    if (doc.type !== "doc") throw new UpgradeError(message);

    const pending = [doc];
    while (pending.length) {
        const node = pending.pop()!;
        if (node.type === "ckayfolAttachment") {
            if (!attachments.has(attachmentId(asObject(node.attrs)?.id))) {
                throw new UpgradeError("Rich-text content refers to a missing attachment.");
            }
        }
        if (node.content !== undefined) {
            if (!Array.isArray(node.content)) throw new UpgradeError(message);
            for (const child of node.content) {
                const object = asObject(child);
                if (!object || typeof object.type !== "string") throw new UpgradeError(message);
                pending.push(object);
            }
        }
    }
}

function legacyEditorDocument(markdown: Row[string], attachments: Map<bigint, Attachment>) {
    if (typeof markdown !== "string") throw new UpgradeError("Legacy rich-text source must be text.");
    const content: object[] = [];
    const addText = (text: string) => {
        if (text) content.push({ type: "paragraph", content: [{ type: "text", text }] });
    };
    let offset = 0;
    for (const match of markdown.matchAll(/!?\[[^\]]*\]\(attachment:(\d+)(?:\?w=(\d+))?\)/g)) {
        const id = attachmentId(match[1]);
        const attachment = attachments.get(id);
        if (!attachment || id > BigInt(Number.MAX_SAFE_INTEGER)) {
            throw new UpgradeError("Legacy text contains a missing or unsupported attachment reference.");
        }
        addText(markdown.slice(offset, match.index));
        const width = match[2] ? Number(match[2]) : null;
        if (width !== null && !Number.isSafeInteger(width)) {
            throw new UpgradeError("Legacy attachment width cannot be represented safely.");
        }
        content.push({
            type: "ckayfolAttachment",
            attrs: {
                id: Number(id),
                fileName: attachment.file_name,
                mimeType: attachment.mime_type,
                width,
            },
        });
        offset = match.index + match[0].length;
    }
    addText(markdown.slice(offset));
    return JSON.stringify({ type: "doc", content });
}

function copySequences(source: Database.Database, target: Database.Database, schema: LegacySchema) {
    type Sequence = { name: string; seq: bigint };
    if (!source.prepare("SELECT 1 FROM sqlite_schema WHERE name = 'sqlite_sequence' AND type = 'table'").get()) {
        return [];
    }
    const entries = source.prepare<[], Sequence>("SELECT name, seq FROM sqlite_sequence").safeIntegers().all();
    const names = new Set<string>();
    const insert = target.prepare("INSERT INTO sqlite_sequence (name, seq) VALUES (?, ?)");
    for (const { name, seq } of entries) {
        const old = schema.sourceTables.get(name);
        if (!old?.autoIncrement || !schema.targetTables.get(name)?.autoIncrement ||
            names.has(name) || typeof seq !== "bigint" || seq < zero) {
            throw new UpgradeError("Invalid legacy auto-increment sequence.");
        }
        const max = source.prepare("SELECT max(id) FROM " + quote(name)).safeIntegers().pluck().get();
        if (typeof max === "bigint" && seq < max) {
            throw new UpgradeError("A legacy auto-increment sequence is behind its record IDs.");
        }
        insert.run(name, seq);
        names.add(name);
    }
    return entries;
}

function checkTaskHierarchy(db: Database.Database) {
    const relations = db.prepare<[], { id: bigint; parent_task_id: bigint }>(
        "SELECT id, parent_task_id FROM tasks WHERE parent_task_id IS NOT NULL"
    ).safeIntegers().all();
    const parents = new Map(relations.map((row) => [row.id, row.parent_task_id]));
    const checked = new Set<bigint>();
    for (const relation of relations) {
        const chain = new Set<bigint>();
        let task: bigint | undefined = relation.id;
        while (task !== undefined && !checked.has(task)) {
            if (chain.has(task)) throw new UpgradeError("Source task hierarchy contains a cycle.");
            chain.add(task);
            task = parents.get(task);
        }
        for (const id of chain) checked.add(id);
    }
}

function localPath(value: string) {
    if (!value.trim() || value !== value.trim() || value.includes("\0") ||
        (path.sep === "/" && (value.includes("\\") || /^[a-z]:/i.test(value))) ||
        (path.sep === "\\" && /^[a-z]:(?![\\/])/i.test(value)) ||
        /^[a-z][a-z\d+.-]*:\/\//i.test(value)) {
        throw new UpgradeError("Local storage path is invalid or uses another operating system's path syntax.");
    }
    return value;
}

function providerRelativePath(root: string, file: string, legacyCwd: string) {
    const relative = path.relative(path.resolve(legacyCwd, root), path.resolve(legacyCwd, localPath(file)));
    if (!relative || relative === ".." || relative.startsWith(".." + path.sep) || path.isAbsolute(relative)) {
        throw new UpgradeError("An unmapped legacy attachment is outside the built-in upload root.");
    }
    const portable = relative.split(path.sep).join("/");
    try {
        providerObjectPath(path.resolve(legacyCwd, root), portable);
    } catch {
        throw new UpgradeError("A legacy attachment has an invalid provider-relative path.");
    }
    return portable;
}

function reconcileStorage(db: Database.Database, options: Options) {
    type Provider = { id: bigint; provider_key: string; provider_type: string; enabled: bigint; config_json: string };
    const providers = db.prepare<[], Provider>(
        "SELECT id, provider_key, provider_type, enabled, config_json FROM storage_providers"
    ).safeIntegers().all();
    let root: string | undefined;
    let providerId: bigint | undefined;
    for (const provider of providers) {
        const config = parseObject(provider.config_json, "A provider has invalid configuration JSON.");
        if (provider.provider_type === "local_folder") {
            if (typeof config.rootPath !== "string" || !config.rootPath.trim()) {
                throw new UpgradeError("A local storage provider has no usable root path.");
            }
            const configuredRoot = localPath(config.rootPath);
            if (options.pinRelativeRoots && !path.isAbsolute(configuredRoot)) {
                db.prepare("UPDATE storage_providers SET config_json = ? WHERE id = ?")
                    .run(JSON.stringify({ ...config, rootPath: path.resolve(options.legacyCwd, configuredRoot) }), provider.id);
            }
        }
        if (provider.provider_key === LOCAL_UPLOAD_PROVIDER_KEY) {
            if (provider.provider_type !== "local_folder" || provider.enabled !== one) {
                throw new UpgradeError("The built-in storage provider has an unsupported type or is disabled.");
            }
            root = localPath(config.rootPath as string);
            providerId = provider.id;
        }
    }

    const addedProviders = providerId === undefined ? 1 : 0;
    if (providerId === undefined) {
        if (!options.uploadRoot) throw new UpgradeError("Supply --upload-root for a database without a built-in provider.");
        root = localPath(options.uploadRoot);
        if (options.pinRelativeRoots) root = path.resolve(options.legacyCwd, root);
        const now = new Date().toISOString();
        const insert = db.prepare(
            "INSERT INTO storage_providers (provider_key, name, provider_type, role, enabled, priority, config_json, created_at, updated_at) VALUES (?, 'Local Upload Storage', 'local_folder', 'primary', 1, 0, ?, ?, ?)"
        );
        providerId = BigInt(insert.safeIntegers().run(
            LOCAL_UPLOAD_PROVIDER_KEY, JSON.stringify({ rootPath: root, managed: true, detachable: false }), now, now
        ).lastInsertRowid);
    } else if (options.uploadRoot &&
        path.relative(path.resolve(options.legacyCwd, root!), path.resolve(options.legacyCwd, localPath(options.uploadRoot)))) {
        throw new UpgradeError("--upload-root conflicts with the stored built-in provider root.");
    }

    const localObjects = db.prepare<[], { object_path: string | null; status: string }>(
        "SELECT o.object_path, o.status FROM attachment_storage_objects o JOIN storage_providers p ON p.id = o.provider_id WHERE p.provider_type = 'local_folder'"
    );
    for (const object of localObjects.iterate()) {
        if (object.object_path === null || object.object_path === "") {
            if (object.status === "available") throw new UpgradeError("An available local storage object has no path.");
        } else {
            try {
                providerObjectPath(options.legacyCwd, object.object_path);
            } catch {
                throw new UpgradeError("A local storage object has an invalid provider-relative path.");
            }
        }
    }

    const unmapped = db.prepare(
        "SELECT id, file_path, file_name, mime_type, size_bytes, created_at, updated_at FROM attachments a WHERE file_path IS NOT NULL AND file_path <> '' AND NOT EXISTS (SELECT 1 FROM attachment_storage_objects o WHERE o.attachment_id = a.id) ORDER BY id"
    ).safeIntegers().all() as Row[];
    const addObject = db.prepare(
        "INSERT INTO attachment_storage_objects (attachment_id, provider_id, object_role, status, active, object_path, file_name, mime_type, size_bytes, created_at, updated_at) VALUES (?, ?, 'original', 'stale', 0, ?, ?, ?, ?, ?, ?)"
    );
    for (const attachment of unmapped) {
        const relative = providerRelativePath(root!, attachment.file_path as string, options.legacyCwd);
        addObject.run(
            attachment.id, providerId, relative, attachment.file_name, attachment.mime_type,
            attachment.size_bytes, attachment.created_at, attachment.updated_at
        );
    }

    if (db.prepare(
        "SELECT 1 FROM attachment_processing_jobs j JOIN attachment_storage_objects o ON o.id = j.storage_object_id WHERE j.attachment_id <> o.attachment_id OR (j.provider_id IS NOT NULL AND j.provider_id <> o.provider_id) LIMIT 1"
    ).get()) {
        throw new UpgradeError("An attachment job disagrees with its storage object or provider.");
    }
    return { providers: addedProviders, objects: unmapped.length };
}

export function copyLegacyData(
    source: Database.Database, target: Database.Database, schema: LegacySchema, options: Options
) {
    if (schema.targetTables.size !== order.length || order.some((name) => !schema.targetTables.has(name))) {
        throw new UpgradeError("The current public schema has no matching upgrade copy plan.");
    }
    const attachments = new Map(source.prepare<[], Attachment>(
        "SELECT id, file_name, mime_type, file_path FROM attachments"
    ).safeIntegers().all().map((attachment) => [attachment.id, attachment]));
    const sourceCounts: Record<string, number> = {};
    const added: Record<string, number> = {};
    const targetCounts: Record<string, number> = {};
    const findProject = target.prepare<[string], { id: bigint }>(
        "SELECT id FROM projects WHERE name = ? COLLATE NOCASE ORDER BY id LIMIT 2"
    ).safeIntegers();
    const addProject = target.prepare(
        "INSERT INTO projects (name, created_at, updated_at) VALUES (?, ?, ?)"
    ).safeIntegers();

    target.transaction(() => {
        target.pragma("defer_foreign_keys = ON");
        const sequences = copySequences(source, target, schema);
        for (const name of order) {
            const old = schema.sourceTables.get(name);
            const current = schema.targetTables.get(name)!;
            const table = quote(name);
            sourceCounts[name] = 0;
            if (!old) continue;

            const retained = new Set(old.columns.map((column) => column.name));
            const derived = name === "tasks" ? ["description_content_json", ...(retained.has("project") ? ["project_id"] : [])]
                : name === "comments" ? ["body_content_json"]
                : name === "attachments" ? ["updated_at"]
                : name === "time_entries" ? ["duration_hours_x100"] : [];
            const fields = current.columns.filter(({ name }) => retained.has(name) || derived.includes(name));
            const names = fields.map((column) => column.name);
            const columns = names.map(quote).join(", ");
            const insert = target.prepare(
                "INSERT INTO " + table + " (" + columns + ") VALUES (" + names.map(() => "?").join(", ") + ")"
            );
            const verify = target.prepare(
                "SELECT " + columns + " FROM " + table + " WHERE " + current.key.map((key) => quote(key) + " = ?").join(" AND ")
            ).safeIntegers().raw();
            const rows = source.prepare(
                "SELECT * FROM " + table + " ORDER BY " + current.key.map(quote).join(", ")
            ).safeIntegers().iterate() as Iterable<Row>;

            for (const row of rows) {
                if (name === "time_entries" && retained.has("duration_minutes")) {
                    const converted = convertMinutes(row.duration_minutes);
                    if (retained.has("duration_hours_x100") && converted !== row.duration_hours_x100) {
                        throw new UpgradeError("Legacy and canonical time durations disagree.");
                    }
                    row.duration_hours_x100 = converted;
                }
                if (name === "attachments" && !retained.has("updated_at")) row.updated_at = row.created_at;
                if (name === "tasks" || name === "comments") {
                    const json = name === "tasks" ? "description_content_json" : "body_content_json";
                    const markdown = name === "tasks" ? "description_markdown" : "body_markdown";
                    const legacyText = row[markdown];
                    // The historical ALTER used an empty document for existing Markdown.
                    if (!retained.has(json) || (row[json] === emptyEditorDocument &&
                        typeof legacyText === "string" && legacyText.trim())) {
                        row[json] = legacyEditorDocument(legacyText, attachments);
                    }
                    checkRichText(row[json], attachments);
                }
                if (name === "tasks" && !retained.has("project_id") && retained.has("project")) {
                    const project = typeof row.project === "string" ? row.project.trim() : "";
                    row.project_id = null;
                    if (project) {
                        const matches = findProject.all(project);
                        if (matches.length > 1) throw new UpgradeError("A legacy project name matches several catalog entries.");
                        if (matches.length) {
                            row.project_id = matches[0].id;
                        } else {
                            row.project_id = BigInt(addProject.run(project, row.created_at, row.updated_at).lastInsertRowid);
                            added.projects = (added.projects ?? 0) + 1;
                        }
                    }
                }

                const values = fields.map((column) => {
                    const value = row[column.name];
                    if (value === null && !column.required) return value;
                    if ((column.type === "TEXT" && typeof value === "string") ||
                        (column.type === "INTEGER" && typeof value === "bigint")) return value;
                    throw new UpgradeError("Invalid stored value for " + name + "." + column.name + ".");
                });
                try {
                    insert.run(...values);
                } catch {
                    throw new UpgradeError("Records in " + name + " violate target constraints.");
                }
                if (!isDeepStrictEqual(verify.get(...current.key.map((key) => row[key])), values)) {
                    throw new UpgradeError("Copied values do not match the source projection in " + name + ".");
                }
                sourceCounts[name]++;
            }
        }

        const storage = reconcileStorage(target, options);
        added.storage_providers = storage.providers;
        added.attachment_storage_objects = storage.objects;
        checkTaskHierarchy(target);
        checkIntegrity(target, "Target");

        for (const name of order) {
            const sourceCount = schema.sourceTables.has(name)
                ? source.prepare("SELECT count(*) FROM " + quote(name)).pluck().get() : 0;
            const count = target.prepare("SELECT count(*) FROM " + quote(name)).pluck().get() as number;
            if (sourceCount !== sourceCounts[name] || count !== sourceCounts[name] + (added[name] ?? 0)) {
                throw new UpgradeError("Record counts do not match for " + name + ".");
            }
            targetCounts[name] = count;
        }
        const targetSequence = target.prepare("SELECT seq FROM sqlite_sequence WHERE name = ?").safeIntegers().pluck();
        for (const { name, seq } of sequences) {
            const value = targetSequence.get(name);
            if (typeof value !== "bigint" || value < seq) {
                throw new UpgradeError("A target auto-increment sequence was not preserved.");
            }
        }
    })();

    return { sourceCounts, targetCounts, added };
}
