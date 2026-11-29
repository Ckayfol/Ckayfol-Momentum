import "server-only";

import { and, eq } from "drizzle-orm";
import { db } from "@/db/client";
import { attachments } from "@/db/schema";
import { AttachmentStillReferenced, deleteAttachmentEverywhere } from "./delete-attachment";

export async function cleanupUnusedInlineAttachmentsForTask(taskId: number) {
    const candidates = db.select({ id: attachments.id }).from(attachments)
        .where(and(eq(attachments.taskId, taskId), eq(attachments.source, "inline"))).all();
    for (const { id } of candidates) {
        try {
            await deleteAttachmentEverywhere(id, taskId, true);
        } catch (error) {
            // An in-use attachment or unavailable provider remains in the catalog for retry.
            if (!(error instanceof AttachmentStillReferenced)) {
                console.warn("Inline attachment cleanup was deferred", error);
            }
        }
    }
}
