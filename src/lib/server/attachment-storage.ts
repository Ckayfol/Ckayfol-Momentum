import "server-only";

import { randomUUID } from "node:crypto";
import { closeSync, constants, fstatSync, fsyncSync, lstatSync, mkdirSync, openSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { and, asc, desc, eq, like, ne } from "drizzle-orm";
import { db, type AppTransaction } from "@/db/client";
import { attachmentProcessingJobs, attachments, attachmentStorageObjects, settings, storageProviders, tasks } from "@/db/schema";
import { getAttachmentFolder, getAttachmentType, LOCAL_UPLOAD_PROVIDER_KEY, sanitizeFileName } from "@/lib/files";
import {
    existingProviderFile,
    getConfiguredProviderRoot,
    isMissing,
    providerObjectPath,
    ProviderUnavailable,
    type ProviderRecord,
    verifyLocalProvider,
} from "@/lib/local-provider-identity";

type Catalog = typeof db | AppTransaction;
type Attachment = typeof attachments.$inferSelect;

export const deleteAttachmentJobType = "delete_local_attachment";
const writeIntentPrefix = "internal:attachment-write:";
const writeRecoveryDelay = 60 * 60 * 1000;

function managedProvider(catalog: Catalog) {
    const provider = catalog.select().from(storageProviders)
        .where(eq(storageProviders.providerKey, LOCAL_UPLOAD_PROVIDER_KEY)).get();
    if (!provider) throw new Error("Local upload storage provider was not found");
    return provider;
}

export function hasPendingAttachmentDeletion(catalog: Catalog, attachmentId: number) {
    return Boolean(catalog.select({ id: attachmentProcessingJobs.id }).from(attachmentProcessingJobs)
        .where(and(eq(attachmentProcessingJobs.attachmentId, attachmentId),
            eq(attachmentProcessingJobs.jobType, deleteAttachmentJobType),
            eq(attachmentProcessingJobs.status, "pending"))).get());
}

function portablePath(value: string) {
    return value.split(path.sep).join("/");
}

function relativeLegacyPath(provider: ReturnType<typeof verifyLocalProvider>, file: string) {
    const absolute = path.resolve(file);
    const configuredRelative = path.relative(provider.configuredRoot, absolute);
    const relative = configuredRelative === ".." || configuredRelative.startsWith(".." + path.sep) || path.isAbsolute(configuredRelative)
        ? path.relative(provider.root, absolute)
        : configuredRelative;
    providerObjectPath(provider.root, relative);
    return portablePath(relative);
}

function copies(catalog: Catalog, attachmentId: number) {
    return catalog.select({ object: attachmentStorageObjects, provider: storageProviders })
        .from(attachmentStorageObjects)
        .innerJoin(storageProviders, eq(attachmentStorageObjects.providerId, storageProviders.id))
        .where(eq(attachmentStorageObjects.attachmentId, attachmentId))
        .orderBy(desc(attachmentStorageObjects.active), asc(storageProviders.priority), asc(attachmentStorageObjects.id))
        .all();
}

export function openAttachmentLocalFile(attachmentId: number, legacyFilePath: string | null) {
    if (hasPendingAttachmentDeletion(db, attachmentId)) return { status: "deletion_pending" } as const;
    let providerUnavailable = false;
    let fileMissing = false;
    function tryOpen(provider: ProviderRecord, objectPath: string, mimeType?: string) {
        let fd: number | undefined;
        try {
            const { root } = verifyLocalProvider(provider);
            const file = existingProviderFile(root, objectPath);
            if (file) {
                fd = openSync(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
                const stat = fstatSync(fd);
                if (!stat.isFile()) throw new Error("Storage object is not a regular file");
                if (verifyLocalProvider(provider).root !== root) {
                    throw new ProviderUnavailable("Storage provider changed while opening a copy", "invalid");
                }
                return { status: "available", file, fd, size: stat.size, mimeType } as const;
            }
            fileMissing = true;
        } catch (error) {
            if (fd !== undefined) closeSync(fd);
            if (error instanceof ProviderUnavailable) providerUnavailable = true;
            if (isMissing(error)) fileMissing = true;
        }
        return null;
    }

    const rows = copies(db, attachmentId);
    for (const { object, provider } of rows) {
        const migratedOriginal = Boolean(legacyFilePath) && provider.providerKey === LOCAL_UPLOAD_PROVIDER_KEY &&
            object.objectRole === "original" &&
            object.status === "stale" && object.lastVerifiedAt === null;
        if (!object.objectPath || (object.status !== "available" && !migratedOriginal)) continue;
        const opened = tryOpen(provider, object.objectPath, object.mimeType);
        if (opened) return opened;
    }

    if (rows.length === 0 && legacyFilePath) {
        try {
            const provider = managedProvider(db);
            const relative = relativeLegacyPath(verifyLocalProvider(provider), legacyFilePath);
            const opened = tryOpen(provider, relative);
            if (opened) return opened;
        } catch (error) {
            if (error instanceof ProviderUnavailable) providerUnavailable = true;
            // A legacy path outside the managed root cannot authorize file access.
        }
    }
    if (providerUnavailable) return { status: "provider_unavailable" } as const;
    if (fileMissing) return { status: "file_missing" } as const;
    return { status: "no_copy" } as const;
}

function pathKey(file: string) {
    return process.platform === "win32" ? file.toLowerCase() : file;
}

function collectClaimedFiles(tx: AppTransaction, attachmentId: number, candidates: Set<string>) {
    const claimed = new Set<string>();
    if (!candidates.size) return claimed;
    const verified = new Map<number, string | null>();
    const others = tx.select({ object: attachmentStorageObjects, provider: storageProviders })
        .from(attachmentStorageObjects)
        .innerJoin(storageProviders, eq(attachmentStorageObjects.providerId, storageProviders.id))
        .where(and(ne(attachmentStorageObjects.attachmentId, attachmentId),
            ne(attachmentStorageObjects.status, "deleted"),
            eq(storageProviders.providerType, "local_folder"))).all();
    for (const { object, provider } of others) {
        if (!object.objectPath) continue;
        try {
            const lexicallyClaimed = pathKey(providerObjectPath(getConfiguredProviderRoot(provider.configJson), object.objectPath));
            if (candidates.has(lexicallyClaimed)) claimed.add(lexicallyClaimed);
            if (!verified.has(provider.id)) {
                try {
                    verified.set(provider.id, verifyLocalProvider(provider).root);
                } catch {
                    verified.set(provider.id, null);
                }
            }
            const root = verified.get(provider.id);
            if (root) {
                const actualClaim = pathKey(providerObjectPath(root, object.objectPath));
                if (candidates.has(actualClaim)) claimed.add(actualClaim);
            }
        } catch {
            // An invalid catalog path cannot authorize a filesystem operation.
        }
    }
    let legacyProvider;
    try {
        legacyProvider = verifyLocalProvider(managedProvider(tx));
    } catch {
        // Lexical legacy claims still protect a matching path during a provider outage.
    }
    for (const { filePath } of tx.select({ filePath: attachments.filePath }).from(attachments)
        .where(ne(attachments.id, attachmentId)).all()) {
        if (!filePath) continue;
        const claim = pathKey(path.resolve(filePath));
        if (candidates.has(claim)) claimed.add(claim);
        if (legacyProvider) {
            try {
                const canonicalClaim = pathKey(providerObjectPath(legacyProvider.root, relativeLegacyPath(legacyProvider, filePath)));
                if (candidates.has(canonicalClaim)) claimed.add(canonicalClaim);
            } catch {
                // An unmapped legacy path is outside this provider.
            }
        }
    }
    return claimed;
}

export function prepareAttachmentFileDeletion(tx: AppTransaction, attachment: Attachment) {
    const entries: Array<{ provider: ProviderRecord; objectPath: string }> = [];
    const rows = copies(tx, attachment.id);
    for (const { object, provider } of rows) {
        if (object.status === "deleted") continue;
        if (provider.providerType !== "local_folder") throw new Error("Storage provider does not support local deletion");
        if (!object.objectPath) throw new Error("Storage provider copy has no path for safe deletion");
        entries.push({ provider, objectPath: object.objectPath });
    }
    if (rows.length === 0 && attachment.filePath) {
        const provider = managedProvider(tx);
        const relative = relativeLegacyPath(verifyLocalProvider(provider), attachment.filePath);
        entries.push({ provider, objectPath: relative });
    }

    const files = new Map<string, (typeof entries)[number]>();
    for (const entry of entries) {
        const { root } = verifyLocalProvider(entry.provider);
        const file = existingProviderFile(root, entry.objectPath);
        if (file) files.set(pathKey(file), entry);
    }
    const shared = collectClaimedFiles(tx, attachment.id, new Set(files.keys()));
    return () => {
        for (const [identity, { provider, objectPath }] of files) {
            if (shared.has(identity)) continue;
            const { root } = verifyLocalProvider(provider);
            const file = existingProviderFile(root, objectPath);
            if (!file) continue;
            if (pathKey(file) !== identity) throw new Error("Storage provider changed during deletion");
            try {
                unlinkSync(file);
            } catch (error) {
                if (!isMissing(error)) throw error;
            }
        }
    };
}

type WriteIntent = { providerId: number; objectPath: string };

function recoverAbandonedWrites(provider: ProviderRecord) {
    const cutoff = new Date(Date.now() - writeRecoveryDelay).toISOString();
    db.transaction((tx) => {
        const { root } = verifyLocalProvider(provider);
        for (const entry of tx.select().from(settings).where(like(settings.key, writeIntentPrefix + "%")).all()) {
            if (entry.updatedAt >= cutoff) continue;
            try {
                const intent: WriteIntent = JSON.parse(entry.valueJson);
                const token = entry.key.slice(writeIntentPrefix.length);
                if (intent.providerId !== provider.id || !/^[0-9a-f-]{36}$/.test(token) ||
                    !path.basename(intent.objectPath).includes(`-${token}-`)) continue;
                const file = existingProviderFile(root, intent.objectPath);
                if (file && collectClaimedFiles(tx, -1, new Set([pathKey(file)])).size === 0) unlinkSync(file);
                tx.delete(settings).where(eq(settings.key, entry.key)).run();
            } catch (error) {
                console.warn("Attachment write recovery will be retried", error);
            }
        }
    }, { behavior: "immediate" });
}

function withNewLocalFile<T>(taskId: number, file: File, contents: Buffer,
    commit: (tx: AppTransaction, info: {
        providerId: number; objectPath: string; filePath: string; fileName: string; mimeType: string; sizeBytes: number; type: string;
    }) => T) {
    const provider = managedProvider(db);
    const { root } = verifyLocalProvider(provider);
    recoverAbandonedWrites(provider);

    const token = randomUUID();
    const key = writeIntentPrefix + token;
    const mimeType = file.type || "application/octet-stream";
    const type = getAttachmentType(mimeType);
    const date = new Date();
    const objectPath = [
        getAttachmentFolder(type),
        String(date.getFullYear()),
        String(date.getMonth() + 1).padStart(2, "0"),
        `task-${taskId}-${date.getTime()}-${token}-${sanitizeFileName(file.name)}`,
    ].join("/");
    const absolutePath = providerObjectPath(root, objectPath);
    const intent: WriteIntent = { providerId: provider.id, objectPath };
    db.insert(settings).values({ key, valueJson: JSON.stringify(intent), updatedAt: date.toISOString() }).run();

    let created = false;
    try {
        return db.transaction((tx) => {
            if (verifyLocalProvider(managedProvider(tx)).root !== root) {
                throw new Error("Managed storage provider changed during upload");
            }
            let parent = root;
            for (const directory of path.relative(root, path.dirname(absolutePath)).split(path.sep)) {
                parent = path.join(parent, directory);
                try {
                    mkdirSync(parent);
                } catch (error) {
                    if ((error as NodeJS.ErrnoException)?.code !== "EEXIST") throw error;
                }
                if (!lstatSync(parent).isDirectory()) throw new Error("Upload paths must stay inside the managed storage provider");
            }
            const descriptor = openSync(absolutePath, "wx");
            created = true;
            try {
                writeFileSync(descriptor, contents);
                fsyncSync(descriptor);
            } finally {
                closeSync(descriptor);
            }
            const result = commit(tx, {
                providerId: provider.id,
                objectPath,
                filePath: portablePath(absolutePath),
                fileName: file.name,
                mimeType,
                type,
                sizeBytes: file.size,
            });
            tx.delete(settings).where(eq(settings.key, key)).run();
            return result;
        }, { behavior: "immediate" });
    } catch (error) {
        try {
            db.transaction((tx) => {
                if (created) {
                    if (verifyLocalProvider(managedProvider(tx)).root !== root) {
                        throw new Error("Managed storage provider changed during rollback");
                    }
                    const file = existingProviderFile(root, objectPath);
                    if (file) unlinkSync(file);
                }
                tx.delete(settings).where(eq(settings.key, key)).run();
            }, { behavior: "immediate" });
        } catch (recoveryError) {
            console.warn("Attachment write remains queued for recovery", recoveryError);
        }
        throw error;
    }
}

function publishCopy(tx: AppTransaction, attachmentId: number, file: {
    providerId: number; objectPath: string; fileName: string; mimeType: string; sizeBytes: number;
}, now: string) {
    tx.insert(attachmentStorageObjects).values({
        attachmentId,
        providerId: file.providerId,
        objectPath: file.objectPath,
        objectRole: "original",
        status: "available",
        active: true,
        fileName: file.fileName,
        mimeType: file.mimeType,
        sizeBytes: file.sizeBytes,
        lastVerifiedAt: now,
        createdAt: now,
        updatedAt: now,
    }).run();
}

export async function createLocalAttachment(input: {
    taskId: number;
    file: File;
    description: string;
    source: "manual" | "inline";
    now: string;
}) {
    if (!input.file.size) throw new Error("File is empty");
    const contents = Buffer.from(await input.file.arrayBuffer());
    return withNewLocalFile(input.taskId, input.file, contents, (tx, file) => {
        const attachment = tx.insert(attachments).values({
            taskId: input.taskId,
            fileName: file.fileName,
            filePath: file.filePath,
            mimeType: file.mimeType,
            sizeBytes: file.sizeBytes,
            type: file.type,
            source: input.source,
            description: input.description,
            storagePolicy: "local_original",
            createdAt: input.now,
            updatedAt: input.now,
        }).returning({
            id: attachments.id,
            taskId: attachments.taskId,
            fileName: attachments.fileName,
            mimeType: attachments.mimeType,
            sizeBytes: attachments.sizeBytes,
            updatedAt: attachments.updatedAt,
            type: attachments.type,
            description: attachments.description,
            createdAt: attachments.createdAt,
        }).get();
        publishCopy(tx, attachment.id, file, input.now);
        tx.update(tasks).set({ updatedAt: input.now }).where(eq(tasks.id, input.taskId)).run();
        return attachment;
    });
}

export async function replaceAttachmentWithLocalFile(input: {
    attachmentId: number;
    expectedTaskId: number;
    file: File;
    now: string;
}) {
    if (!input.file.size) throw new Error("File is empty");
    const contents = Buffer.from(await input.file.arrayBuffer());
    return withNewLocalFile(input.expectedTaskId, input.file, contents, (tx, file) => {
        const previous = tx.select().from(attachments)
            .where(and(eq(attachments.id, input.attachmentId), eq(attachments.taskId, input.expectedTaskId))).get();
        if (!previous || hasPendingAttachmentDeletion(tx, previous.id)) throw new Error("Attachment is unavailable for replacement");

        // Keep previous copies addressable by existing jobs and available for explicit deletion.
        const previousCopies = copies(tx, previous.id);
        if (!previousCopies.length && previous.filePath) {
            const oldPath = relativeLegacyPath(verifyLocalProvider(managedProvider(tx)), previous.filePath);
            tx.insert(attachmentStorageObjects).values({
                attachmentId: previous.id, providerId: file.providerId,
                objectRole: "original", status: "superseded", active: false, objectPath: oldPath,
                fileName: previous.fileName, mimeType: previous.mimeType, sizeBytes: previous.sizeBytes,
                createdAt: previous.createdAt, updatedAt: input.now,
            }).run();
        } else {
            tx.update(attachmentStorageObjects).set({ active: false, status: "superseded", updatedAt: input.now })
                .where(and(eq(attachmentStorageObjects.attachmentId, previous.id), ne(attachmentStorageObjects.status, "deleted"))).run();
        }
        tx.update(attachments).set({
            fileName: file.fileName, filePath: file.filePath, mimeType: file.mimeType, sizeBytes: file.sizeBytes,
            type: file.type, storagePolicy: "local_original", updatedAt: input.now,
        }).where(eq(attachments.id, previous.id)).run();
        publishCopy(tx, previous.id, file, input.now);
        tx.update(tasks).set({ updatedAt: input.now }).where(eq(tasks.id, input.expectedTaskId)).run();
    });
}
