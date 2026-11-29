"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { CkayfolEditor } from "@/components/attachments/ckayfol-editor";

type AddCommentFormProps = {
    taskId: number;
    action: (formData: FormData) => void | Promise<void>;
};

function getErrorMessage(error: unknown): string {
    if (error instanceof Error) return error.message;
    return "Failed to add comment";
}

async function deleteTemporaryAttachment(attachmentId: number) {
    try {
        const response = await fetch(`/api/attachments/${attachmentId}?unreferenced=1`, {
            method: "DELETE",
        });

        if (response.status === 409) return;
        if (!response.ok) {
            const payload = await response.json().catch(() => null);
            const message = String(payload?.error || "");

            if (message.toLowerCase().includes("not found")) {
                return;
            }

            throw new Error(message || "Failed to delete temporary attachment");
        }
    } catch (error) {
        console.error(error);
    }
}

export function AddCommentForm({ taskId, action }: AddCommentFormProps) {
    const router = useRouter();
    const formRef = useRef<HTMLFormElement | null>(null);
    const temporaryAttachmentIdsRef = useRef<Set<number>>(new Set());
    const currentEditorAttachmentIdsRef = useRef<Set<number>>(new Set());

    const [editorKey, setEditorKey] = useState(0);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [errorMessage, setErrorMessage] = useState<string | null>(null);

    async function cleanupUncommittedTemporaryAttachments() {
        const currentIds = currentEditorAttachmentIdsRef.current;
        const temporaryIds = Array.from(temporaryAttachmentIdsRef.current);

        const idsToDelete = temporaryIds.filter(
            (attachmentId) => !currentIds.has(attachmentId)
        );

        temporaryAttachmentIdsRef.current.clear();
        currentEditorAttachmentIdsRef.current.clear();

        await Promise.all(
            idsToDelete.map((attachmentId) => deleteTemporaryAttachment(attachmentId))
        );
    }

    useEffect(() => {
        const temporaryIds = temporaryAttachmentIdsRef.current;
        const editorIds = currentEditorAttachmentIdsRef.current;
        return () => {
            const ids = Array.from(temporaryIds);

            temporaryIds.clear();
            editorIds.clear();

            for (const attachmentId of ids) {
                void deleteTemporaryAttachment(attachmentId);
            }
        };
    }, []);

    async function handleSubmit(formData: FormData) {
        setIsSubmitting(true);
        setErrorMessage(null);

        try {
            await action(formData);

            await cleanupUncommittedTemporaryAttachments();

            setEditorKey((current) => current + 1);
            router.refresh();
        } catch (error) {
            setErrorMessage(getErrorMessage(error));
        } finally {
            setIsSubmitting(false);
        }
    }

    return (
        <form ref={formRef} action={handleSubmit} className="space-y-2">
            <CkayfolEditor
                key={editorKey}
                taskId={taskId}
                name="bodyContentJson"
                embedded
                placeholder="Add a note, worklog detail, investigation result, reminder..."
                onTemporaryAttachmentUploaded={(attachmentId) => {
                    temporaryAttachmentIdsRef.current.add(attachmentId);
                }}
                onEditorAttachmentIdsChanged={(attachmentIds) => {
                    const editorIds = currentEditorAttachmentIdsRef.current;
                    editorIds.clear();
                    for (const id of attachmentIds) editorIds.add(id);
                }}
                onAltEnterSubmit={() => {
                    formRef.current?.requestSubmit();
                }}
                toolbarActions={
                    <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        className="h-8 rounded-md border px-3 shadow-sm"
                        disabled={isSubmitting}
                        onClick={() => {
                            formRef.current?.requestSubmit();
                        }}
                    >
                        {isSubmitting ? "Adding..." : "Add comment"}
                    </Button>
                }
            />

            {errorMessage ? (
                <p className="text-sm text-destructive">{errorMessage}</p>
            ) : null}
        </form>
    );
}