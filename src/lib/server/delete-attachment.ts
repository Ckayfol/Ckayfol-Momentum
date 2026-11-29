import "server-only";

import { and, eq, inArray } from "drizzle-orm";
import { db, type AppTransaction } from "@/db/client";
import { attachmentProcessingJobs, attachments, comments, tasks } from "@/db/schema";
import { nowIso } from "@/lib/dates";
import { deleteAttachmentJobType, hasPendingAttachmentDeletion, prepareAttachmentFileDeletion } from "./attachment-storage";

const legacyToken = /!?\[[^\]]*\]\(attachment:(\d+)(?:\?w=\d+)?\)/g;

export class AttachmentStillReferenced extends Error {
    constructor() {
        super("The attachment is still referenced by a document");
    }
}

type EditorNode = {
    type?: string;
    attrs?: { id?: unknown };
    content?: EditorNode[];
};

function editorTree(value: string): EditorNode | null {
    if (!value.trim()) return null;
    try {
        const doc = JSON.parse(value);
        return doc?.type === "doc" ? doc : null;
    } catch {
        if (value.includes("ckayfolAttachment")) throw new Error("Unable to check references in an invalid editor document");
        return null;
    }
}

function attachmentNodeId(node: EditorNode) {
    const raw = node.attrs?.id;
    if (node.type !== "ckayfolAttachment" || typeof raw !== "number" && typeof raw !== "string") return null;
    const id = Number(raw);
    return Number.isSafeInteger(id) && id > 0 ? id : null;
}

export function documentAttachmentIds(json: string, markdown = "") {
    const ids = new Set<number>();
    const doc = editorTree(json);
    const nodes = doc ? [doc] : [];
    while (nodes.length) {
        const node = nodes.pop();
        if (!node || typeof node !== "object") continue;
        const id = attachmentNodeId(node);
        if (id !== null) ids.add(id);
        if (Array.isArray(node.content)) nodes.push(...node.content);
    }
    for (const [, raw] of markdown.matchAll(legacyToken)) {
        const id = Number(raw);
        if (Number.isSafeInteger(id) && id > 0) ids.add(id);
    }
    return ids;
}

export function assertDocumentAttachmentsAvailable(tx: AppTransaction, json: string) {
    const ids = [...documentAttachmentIds(json)];
    if (!ids.length) return;
    const existing = tx.select({ id: attachments.id }).from(attachments).where(inArray(attachments.id, ids)).all();
    if (existing.length !== ids.length || ids.some((id) => hasPendingAttachmentDeletion(tx, id))) {
        throw new Error("The document refers to an unavailable attachment");
    }
}

function removeReference(json: string, markdown: string, id: number) {
    function strip(node: EditorNode): EditorNode {
        if (Array.isArray(node?.content)) {
            node.content = node.content.filter((child) => !child || attachmentNodeId(child) !== id).map(strip);
        }
        return node;
    }
    const doc = editorTree(json);
    return {
        json: doc ? JSON.stringify(strip(doc)) : json,
        markdown: markdown.replace(legacyToken, (token, raw: string) => Number(raw) === id ? "" : token),
    };
}

export async function deleteAttachmentEverywhere(attachmentId: number, expectedTaskId?: number, onlyIfUnreferenced = false): Promise<number> {
    function plan(tx: AppTransaction) {
        const attachment = tx.select().from(attachments).where(eq(attachments.id, attachmentId)).get();
        if (!attachment || expectedTaskId !== undefined && attachment.taskId !== expectedTaskId) {
            throw new Error("Attachment not found");
        }
        const taskDocs = tx.select({ id: tasks.id, markdown: tasks.descriptionMarkdown, json: tasks.descriptionContentJson }).from(tasks).all()
            .filter(({ json, markdown }) => documentAttachmentIds(json, markdown).has(attachmentId));
        const commentDocs = tx.select({ id: comments.id, taskId: comments.taskId, markdown: comments.bodyMarkdown, json: comments.bodyContentJson }).from(comments).all()
            .filter(({ json, markdown }) => documentAttachmentIds(json, markdown).has(attachmentId));
        if (taskDocs.some(({ id }) => id !== attachment.taskId) || commentDocs.some(({ taskId }) => taskId !== attachment.taskId) ||
            onlyIfUnreferenced && (taskDocs.length > 0 || commentDocs.length > 0)) {
            throw new AttachmentStillReferenced();
        }
        return { taskId: attachment.taskId, taskDocs, commentDocs, removeFiles: prepareAttachmentFileDeletion(tx, attachment) };
    }

    const now = nowIso();
    db.transaction((tx) => {
        plan(tx);
        if (!hasPendingAttachmentDeletion(tx, attachmentId)) {
            tx.insert(attachmentProcessingJobs).values({
                attachmentId,
                jobType: deleteAttachmentJobType,
                status: "pending",
                createdAt: now,
                updatedAt: now,
            }).run();
        }
    }, { behavior: "immediate" });

    return db.transaction((tx) => {
        const { taskId, taskDocs, commentDocs, removeFiles } = plan(tx);
        for (const task of taskDocs) {
            const value = removeReference(task.json, task.markdown, attachmentId);
            tx.update(tasks).set({ descriptionContentJson: value.json, descriptionMarkdown: value.markdown })
                .where(eq(tasks.id, task.id)).run();
        }
        for (const comment of commentDocs) {
            const value = removeReference(comment.json, comment.markdown, attachmentId);
            tx.update(comments).set({ bodyContentJson: value.json, bodyMarkdown: value.markdown, updatedAt: now })
                .where(eq(comments.id, comment.id)).run();
        }
        tx.update(tasks).set({ updatedAt: now }).where(eq(tasks.id, taskId)).run();
        tx.delete(attachments).where(and(eq(attachments.id, attachmentId), eq(attachments.taskId, taskId))).run();
        // The committed intent and all catalog rows survive any failure here. Retrying
        // re-verifies each provider and accepts files already removed on a verified root.
        removeFiles();
        return taskId;
    }, { behavior: "immediate" });
}
