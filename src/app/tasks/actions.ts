"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq, sql } from "drizzle-orm";
import { assertDocumentAttachmentsAvailable, deleteAttachmentEverywhere } from "@/lib/server/delete-attachment";
import { cleanupUnusedInlineAttachmentsForTask } from "@/lib/server/cleanup-inline-attachments";
import { db, type AppTransaction } from "@/db/client";
import {
    attachments,
    clients,
    comments,
    projects,
    subprojects,
    tags,
    taskTags,
    tasks,
    timeEntries,
} from "@/db/schema";
import { nowIso } from "@/lib/dates";
import { DEFAULT_TASK_ASSIGNEE } from "@/lib/task-assignee";
import { parseDurationHoursToX100 } from "@/lib/time";
import {
    createLocalAttachment,
    hasPendingAttachmentDeletion,
    replaceAttachmentWithLocalFile,
} from "@/lib/server/attachment-storage";

function revalidateTask(taskId: number) {
    revalidatePath(`/tasks/${taskId}`);
    revalidatePath("/tasks");
    revalidatePath("/dashboard");
}

type EditorJsonNode = {
    type?: string;
    text?: string;
    content?: EditorJsonNode[];
};

function hasMeaningfulEditorContent(node: EditorJsonNode): boolean {
    if (typeof node.text === "string" && node.text.trim()) {
        return true;
    }

    if (node.type === "ckayfolAttachment") {
        return true;
    }

    if (!Array.isArray(node.content)) {
        return false;
    }

    return node.content.some(hasMeaningfulEditorContent);
}

function validateEditorJson(value: string, fieldName: string): string {
    const trimmed = value.trim();

    if (!trimmed) {
        throw new Error(`${fieldName} cannot be empty`);
    }

    let parsed: unknown;

    try {
        parsed = JSON.parse(trimmed);
    } catch {
        throw new Error(`${fieldName} has invalid editor content`);
    }

    if (
        !parsed ||
        typeof parsed !== "object" ||
        !("type" in parsed) ||
        parsed.type !== "doc"
    ) {
        throw new Error(`${fieldName} has invalid editor document`);
    }

    const editorDocument = parsed as EditorJsonNode;

    if (!hasMeaningfulEditorContent(editorDocument)) {
        throw new Error(`${fieldName} cannot be empty`);
    }

    return trimmed;
}

function createEditorJsonFromPlainText(value: string): string {
    const text = value.trim();

    if (!text) {
        return JSON.stringify({
            type: "doc",
            content: [],
        });
    }

    return JSON.stringify({
        type: "doc",
        content: [
            {
                type: "paragraph",
                content: [
                    {
                        type: "text",
                        text,
                    },
                ],
            },
        ],
    });
}

function normalizeChoiceName(value: string): string {
    return value.trim().replace(/\s+/g, " ");
}

function splitTagNames(value: string): string[] {
    return value
        .split(/[,\n]/)
        .map((item) => normalizeChoiceName(item))
        .filter(Boolean)
        .filter((item, index, array) => {
            return (
                array.findIndex(
                    (candidate) =>
                        candidate.toLowerCase() === item.toLowerCase()
                ) === index
            );
        });
}


function findOrCreateClient(tx: AppTransaction, nameRaw: string) {
    const name = normalizeChoiceName(nameRaw);

    if (!name) return null;

    const existing = tx
        .select()
        .from(clients)
        .where(sql`lower(${clients.name}) = lower(${name})`)
        .get();

    if (existing) return existing.id;

    const now = nowIso();

    return tx
        .insert(clients)
        .values({
            name,
            createdAt: now,
            updatedAt: now,
        })
        .returning({ id: clients.id }).get().id;
}

function findOrCreateProject(tx: AppTransaction, nameRaw: string) {
    const name = normalizeChoiceName(nameRaw);

    if (!name) return null;

    const existing = tx
        .select()
        .from(projects)
        .where(sql`lower(${projects.name}) = lower(${name})`)
        .get();

    if (existing) return existing.id;

    const now = nowIso();

    return tx
        .insert(projects)
        .values({
            name,
            createdAt: now,
            updatedAt: now,
        })
        .returning({ id: projects.id }).get().id;
}

function findOrCreateSubproject(tx: AppTransaction, nameRaw: string, projectId: number | null) {
    const name = normalizeChoiceName(nameRaw);

    if (!name) return null;

    const existing = tx
        .select()
        .from(subprojects)
        .where(sql`lower(${subprojects.name}) = lower(${name})`)
        .get();

    if (existing) return existing.id;

    const now = nowIso();

    return tx
        .insert(subprojects)
        .values({
            name,
            projectId,
            createdAt: now,
            updatedAt: now,
        })
        .returning({ id: subprojects.id }).get().id;
}

function findOrCreateTag(tx: AppTransaction, nameRaw: string) {
    const name = normalizeChoiceName(nameRaw);

    if (!name) return null;

    const existing = tx
        .select()
        .from(tags)
        .where(sql`lower(${tags.name}) = lower(${name})`)
        .get();

    if (existing) return existing.id;

    const now = nowIso();

    return tx
        .insert(tags)
        .values({
            name,
            createdAt: now,
            updatedAt: now,
        })
        .returning({ id: tags.id }).get().id;
}

export async function createTask(formData: FormData) {
    const title = String(formData.get("title") || "").trim();
    const status = String(formData.get("status") || "todo");
    const priority = String(formData.get("priority") || "normal");

    if (!title) {
        throw new Error("Task title is required");
    }

    const now = nowIso();

    const result = await db
        .insert(tasks)
        .values({
            title,
            descriptionMarkdown: "",
            descriptionContentJson: createEditorJsonFromPlainText(""),
            status,
            priority,
            assignedTo: DEFAULT_TASK_ASSIGNEE,
            etaHoursX100: 0,
            createdAt: now,
            updatedAt: now,
        })
        .returning({ id: tasks.id });

    revalidatePath("/tasks");
    revalidatePath("/dashboard");

    redirect(`/tasks/${result[0].id}?edit=description`);
}

export async function updateTaskStatus(taskId: number, status: string) {
    await db
        .update(tasks)
        .set({
            status,
            updatedAt: nowIso(),
        })
        .where(eq(tasks.id, taskId));

    revalidateTask(taskId);
}

export async function archiveTask(taskId: number) {
    await db
        .update(tasks)
        .set({
            status: "archived",
            updatedAt: nowIso(),
        })
        .where(eq(tasks.id, taskId));

    revalidateTask(taskId);
}

export async function updateTaskTitle(taskId: number, formData: FormData) {
    const title = String(formData.get("title") || "").trim();

    if (!title) {
        throw new Error("Task subject is required");
    }

    await db
        .update(tasks)
        .set({
            title,
            updatedAt: nowIso(),
        })
        .where(eq(tasks.id, taskId));

    revalidateTask(taskId);
}

export async function updateTaskSummary(taskId: number, formData: FormData) {
    const status = String(formData.get("status") || "todo");
    const priority = String(formData.get("priority") || "normal");
    const clientName = String(formData.get("clientName") || "");
    const projectName = String(formData.get("projectName") || "");
    const subprojectName = String(formData.get("subprojectName") || "");
    const tagNamesRaw = String(formData.get("tagNames") || "");
    const deadlineRaw = String(formData.get("deadline") || "").trim();
    const etaHoursRaw = String(formData.get("etaHours") || "").trim();

    const allowedStatuses = ["todo", "in_progress", "done", "archived"];
    const allowedPriorities = ["low", "normal", "high", "urgent"];

    if (!allowedStatuses.includes(status)) {
        throw new Error("Invalid task status");
    }

    if (!allowedPriorities.includes(priority)) {
        throw new Error("Invalid task priority");
    }

    const etaHoursX100 = etaHoursRaw ? parseDurationHoursToX100(etaHoursRaw) : 0;
    const tagNames = splitTagNames(tagNamesRaw);
    const now = nowIso();
    db.transaction((tx) => {
        const clientId = findOrCreateClient(tx, clientName);
        const projectId = findOrCreateProject(tx, projectName);
        const subprojectId = findOrCreateSubproject(tx, subprojectName, projectId);
        const tagIds = tagNames.map((name) => findOrCreateTag(tx, name)).filter((id) => id !== null);
        const update = tx.update(tasks).set({
            status, priority, clientId, projectId, subprojectId,
            deadline: deadlineRaw || null, etaHoursX100, updatedAt: now,
        }).where(eq(tasks.id, taskId)).run();
        if (!update.changes) throw new Error("Task not found");
        tx.delete(taskTags).where(eq(taskTags.taskId, taskId)).run();
        for (const tagId of tagIds) tx.insert(taskTags).values({ taskId, tagId }).run();
    }, { behavior: "immediate" });

    revalidateTask(taskId);
}

export async function addTimeEntry(taskId: number, formData: FormData) {
    const date = String(formData.get("date") || "").trim();
    const durationHoursRaw = String(formData.get("durationHours") || "").trim();
    const billableValue = String(formData.get("billable") || "false");
    const description = String(formData.get("description") || "").trim();

    if (!date) {
        throw new Error("Date is required");
    }

    if (!description) {
        throw new Error("Time entry description is required");
    }

    const durationHoursX100 = parseDurationHoursToX100(durationHoursRaw);
    const billable = billableValue === "true" || billableValue === "on";
    const now = nowIso();

    await db.insert(timeEntries).values({
        taskId,
        date,
        durationHoursX100,
        billable,
        description,
        createdAt: now,
        updatedAt: now,
    });

    await db
        .update(tasks)
        .set({
            updatedAt: now,
        })
        .where(eq(tasks.id, taskId));

    revalidateTask(taskId);
}

export async function updateTimeEntryDescription(
    taskId: number,
    timeEntryId: number,
    formData: FormData
) {
    const description = String(formData.get("description") || "").trim();

    if (!description) {
        throw new Error("Time entry description is required");
    }

    const rows = await db
        .select()
        .from(timeEntries)
        .where(eq(timeEntries.id, timeEntryId))
        .limit(1);

    const entry = rows[0];

    if (!entry || entry.taskId !== taskId) {
        throw new Error("Time entry not found");
    }

    const now = nowIso();

    await db
        .update(timeEntries)
        .set({
            description,
            updatedAt: now,
        })
        .where(eq(timeEntries.id, timeEntryId));

    await db
        .update(tasks)
        .set({
            updatedAt: now,
        })
        .where(eq(tasks.id, taskId));

    revalidateTask(taskId);
}

export async function deleteTimeEntry(taskId: number, timeEntryId: number) {
    const rows = await db
        .select()
        .from(timeEntries)
        .where(eq(timeEntries.id, timeEntryId))
        .limit(1);

    const entry = rows[0];

    if (!entry || entry.taskId !== taskId) {
        throw new Error("Time entry not found");
    }

    await db.delete(timeEntries).where(eq(timeEntries.id, timeEntryId));

    await db
        .update(tasks)
        .set({
            updatedAt: nowIso(),
        })
        .where(eq(tasks.id, taskId));

    revalidateTask(taskId);
}

export async function addComment(taskId: number, formData: FormData) {
    const bodyContentJson = validateEditorJson(
        String(formData.get("bodyContentJson") || ""),
        "Comment"
    );

    const now = nowIso();

    db.transaction((tx) => {
        assertDocumentAttachmentsAvailable(tx, bodyContentJson);
        tx.insert(comments).values({
            taskId, bodyMarkdown: "", bodyContentJson, createdAt: now, updatedAt: now,
        }).run();
        tx.update(tasks).set({ updatedAt: now }).where(eq(tasks.id, taskId)).run();
    }, { behavior: "immediate" });

    await cleanupUnusedInlineAttachmentsForTask(taskId);

    revalidateTask(taskId);
}

export async function updateComment(
    taskId: number,
    commentId: number,
    formData: FormData
) {
    const bodyContentJson = validateEditorJson(
        String(formData.get("bodyContentJson") || ""),
        "Comment"
    );

    const now = nowIso();
    db.transaction((tx) => {
        assertDocumentAttachmentsAvailable(tx, bodyContentJson);
        const updated = tx.update(comments).set({ bodyContentJson, bodyMarkdown: "", updatedAt: now })
            .where(and(eq(comments.id, commentId), eq(comments.taskId, taskId))).run();
        if (!updated.changes) throw new Error("Comment not found");
        tx.update(tasks).set({ updatedAt: now }).where(eq(tasks.id, taskId)).run();
    }, { behavior: "immediate" });

    await cleanupUnusedInlineAttachmentsForTask(taskId);

    revalidateTask(taskId);
}

export async function deleteComment(taskId: number, commentId: number) {
    db.transaction((tx) => {
        const removed = tx.delete(comments).where(and(eq(comments.id, commentId), eq(comments.taskId, taskId))).run();
        if (!removed.changes) throw new Error("Comment not found");
        tx.update(tasks).set({ updatedAt: nowIso() }).where(eq(tasks.id, taskId)).run();
    }, { behavior: "immediate" });

    await cleanupUnusedInlineAttachmentsForTask(taskId);

    revalidateTask(taskId);
}

export async function updateTaskDescription(taskId: number, formData: FormData) {
    const descriptionContentJson = validateEditorJson(
        String(formData.get("descriptionContentJson") || ""),
        "Description"
    );

    db.transaction((tx) => {
        assertDocumentAttachmentsAvailable(tx, descriptionContentJson);
        const updated = tx.update(tasks).set({ descriptionContentJson, descriptionMarkdown: "", updatedAt: nowIso() })
            .where(eq(tasks.id, taskId)).run();
        if (!updated.changes) throw new Error("Task not found");
    }, { behavior: "immediate" });

    await cleanupUnusedInlineAttachmentsForTask(taskId);

    revalidateTask(taskId);
}

export async function addAttachment(
    taskId: number,
    formData: FormData
) {
    const file =
        formData.get("file");

    const description = String(
        formData.get("description") || ""
    ).trim();

    if (!(file instanceof File)) {
        throw new Error(
            "File is required"
        );
    }

    const now = nowIso();

    await createLocalAttachment({
        taskId,
        file,
        description,
        source: "manual",
        now,
    });

    revalidateTask(taskId);
}

export async function replaceAttachment(
    taskId: number,
    attachmentId: number,
    formData: FormData
) {
    const file =
        formData.get("file");

    if (!(file instanceof File)) {
        throw new Error(
            "File is required"
        );
    }

    const now = nowIso();

    await replaceAttachmentWithLocalFile({
        attachmentId,
        expectedTaskId: taskId,
        file,
        now,
    });

    revalidateTask(taskId);
}

export async function updateAttachmentDescription(
    taskId: number,
    attachmentId: number,
    formData: FormData
) {
    const description = String(formData.get("description") || "").trim();

    const now = nowIso();
    db.transaction((tx) => {
        if (hasPendingAttachmentDeletion(tx, attachmentId)) throw new Error("Attachment deletion is pending");
        const updated = tx.update(attachments).set({ description, updatedAt: now })
            .where(and(eq(attachments.id, attachmentId), eq(attachments.taskId, taskId))).run();
        if (!updated.changes) throw new Error("Attachment not found");
        tx.update(tasks).set({ updatedAt: now }).where(eq(tasks.id, taskId)).run();
    }, { behavior: "immediate" });
    revalidateTask(taskId);
}

export async function deleteAttachment(taskId: number, attachmentId: number) {
    const affectedTaskId = await deleteAttachmentEverywhere(
        attachmentId,
        taskId
    );

    revalidateTask(affectedTaskId);
}

function parseHoursToX100(value: string): number {
    const normalized = value.replace(",", ".").trim();

    if (!normalized) {
        throw new Error("Duration is required");
    }

    const parsed = Number(normalized);

    if (!Number.isFinite(parsed) || parsed < 0) {
        throw new Error("Invalid duration");
    }

    return Math.round(parsed * 100);
}

export async function updateTimeEntry(
    taskId: number,
    entryId: number,
    formData: FormData
) {
    const date = String(formData.get("date") || "").trim();
    const durationRaw = String(formData.get("durationHours") || "").trim();
    const description = String(formData.get("description") || "").trim();
    const billableRaw = String(formData.get("billable") || "false").trim();

    if (!date) {
        throw new Error("Date is required");
    }

    const durationHoursX100 = parseHoursToX100(durationRaw);
    const billable =
        billableRaw === "true" ||
        billableRaw === "1" ||
        billableRaw === "on";

    await db
        .update(timeEntries)
        .set({
            date,
            durationHoursX100,
            billable,
            description,
            updatedAt: nowIso(),
        })
        .where(and(eq(timeEntries.id, entryId), eq(timeEntries.taskId, taskId)));

    revalidatePath(`/tasks/${taskId}`);
}

export async function createChildTask(parentTaskId: number, formData: FormData) {
    const title = String(formData.get("title") || "").trim();

    if (!title) {
        throw new Error("Child task title is required");
    }

    db.transaction((tx) => {
        const parentTask = tx
            .select()
            .from(tasks)
            .where(eq(tasks.id, parentTaskId))
            .get();

        if (!parentTask) {
            throw new Error("Parent task not found");
        }

        const sort = tx
            .select({
                maxSortOrder: sql<number>`coalesce(max(${tasks.sortOrder}), 0)`,
            })
            .from(tasks)
            .where(eq(tasks.parentTaskId, parentTaskId)).get();

        const nextSortOrder = Number(sort?.maxSortOrder || 0) + 100;
        const now = nowIso();

        const child = tx
            .insert(tasks)
            .values({
                parentTaskId,
                requirementId: parentTask.requirementId,
                title,
                descriptionMarkdown: "",
                descriptionContentJson: createEditorJsonFromPlainText(""),
                status: "todo",
                priority: parentTask.priority || "normal",
                clientId: parentTask.clientId,
                projectId: parentTask.projectId,
                subprojectId: parentTask.subprojectId,
                assignedTo: parentTask.assignedTo || DEFAULT_TASK_ASSIGNEE,
                deadline: parentTask.deadline,
                etaHoursX100: 0,
                sortOrder: nextSortOrder,
                externalUrl: null,
                externalId: null,
                createdAt: now,
                updatedAt: now,
            })
            .returning({
                id: tasks.id,
            }).get();

        const parentTags = tx
            .select({
                tagId: taskTags.tagId,
            })
            .from(taskTags)
            .where(eq(taskTags.taskId, parentTaskId)).all();

        if (parentTags.length > 0) {
            tx.insert(taskTags).values(
                parentTags.map((tag) => ({
                    taskId: child.id,
                    tagId: tag.tagId,
                }))
            ).run();
        }

        tx
            .update(tasks)
            .set({
                updatedAt: now,
            })
            .where(eq(tasks.id, parentTaskId)).run();
    }, { behavior: "immediate" });

    revalidatePath(`/tasks/${parentTaskId}`);
    revalidatePath("/tasks");
    revalidatePath("/dashboard");
}
