"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check, Pencil, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { CkayfolContentView } from "@/components/attachments/ckayfol-content-view";
import { CkayfolEditor } from "@/components/attachments/ckayfol-editor";

type ServerFormAction = (formData: FormData) => void | Promise<void>;

type InlineRichTextFieldProps = {
    taskId: number;
    name: string;
    readOnlyClassName?: string;
    readOnlyActionsTopClassName?: string;
    value: string;
    placeholder: string;
    emptyText: string;
    action: ServerFormAction;
    startEditing?: boolean;
    readOnlyToolbarActions?: ReactNode;
    editorToolbarActions?: ReactNode;
};

function getErrorMessage(error: unknown): string {
    if (error instanceof Error) return error.message;
    return "Failed to save changes";
}

function isEditorContentEmpty(value: string): boolean {
    if (!value.trim()) return true;

    try {
        const parsed = JSON.parse(value) as {
            type?: string;
            content?: unknown[];
        };

        if (parsed.type !== "doc") return false;

        return !parsed.content || parsed.content.length === 0;
    } catch {
        return value.trim().length === 0;
    }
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

export function InlineRichTextField({
    taskId,
    name,
    value,
    placeholder,
    emptyText,
    readOnlyActionsTopClassName,
    action,
    readOnlyClassName = "",
    startEditing = false,
    readOnlyToolbarActions,
    editorToolbarActions,
}: InlineRichTextFieldProps) {
    const router = useRouter();
    const formRef = useRef<HTMLFormElement | null>(null);
    const readOnlyBodyRef = useRef<HTMLDivElement | null>(null);
    const temporaryAttachmentIdsRef = useRef<Set<number>>(new Set());
    const currentEditorAttachmentIdsRef = useRef<Set<number>>(new Set());

    const [hasCompactReadOnlyBody, setHasCompactReadOnlyBody] = useState(false);
    const [isEditing, setIsEditing] = useState(startEditing);
    const [editorKey, setEditorKey] = useState(0);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [errorMessage, setErrorMessage] = useState<string | null>(null);

    const [localSavedValue, setLocalSavedValue] = useState<{
        baseValue: string;
        value: string;
    } | null>(null);

    const currentValue =
        localSavedValue && localSavedValue.baseValue === value
            ? localSavedValue.value
            : value;

    const isEmpty = isEditorContentEmpty(currentValue);

    async function cleanupAllTemporaryAttachments() {
        const ids = Array.from(temporaryAttachmentIdsRef.current);

        temporaryAttachmentIdsRef.current.clear();
        currentEditorAttachmentIdsRef.current.clear();

        await Promise.all(ids.map((attachmentId) => deleteTemporaryAttachment(attachmentId)));
    }

    async function cleanupUncommittedTemporaryAttachments() {
        const currentIds = currentEditorAttachmentIdsRef.current;
        const temporaryIds = Array.from(temporaryAttachmentIdsRef.current);

        const idsToDelete = temporaryIds.filter(
            (attachmentId) => !currentIds.has(attachmentId)
        );

        temporaryAttachmentIdsRef.current.clear();
        currentEditorAttachmentIdsRef.current.clear();

        await Promise.all(idsToDelete.map((attachmentId) => deleteTemporaryAttachment(attachmentId)));
    }

    async function handleSubmit(formData: FormData) {
        const nextValue = String(formData.get(name) || "");

        setIsSubmitting(true);
        setErrorMessage(null);

        try {
            await action(formData);

            await cleanupUncommittedTemporaryAttachments();

            setLocalSavedValue({
                baseValue: value,
                value: nextValue,
            });

            setIsEditing(false);
            setEditorKey((current) => current + 1);

            if (window.location.search) {
                router.replace(window.location.pathname, {
                    scroll: false,
                });
            }

            router.refresh();
        } catch (error) {
            setErrorMessage(getErrorMessage(error));
        } finally {
            setIsSubmitting(false);
        }
    }

    async function cancelEditing() {
        await cleanupAllTemporaryAttachments();

        setIsEditing(false);
        setErrorMessage(null);
        setEditorKey((current) => current + 1);

        if (window.location.search) {
            router.replace(window.location.pathname, {
                scroll: false,
            });
        }

        router.refresh();
    }

    useEffect(() => {
        if (isEditing) return;

        const body = readOnlyBodyRef.current;

        if (!body) return;

        let animationFrameId = 0;

        function measure() {
            if (!readOnlyBodyRef.current) return;

            const height = readOnlyBodyRef.current.getBoundingClientRect().height;
            const nextHasCompactReadOnlyBody = height <= 44;

            setHasCompactReadOnlyBody((current) =>
                current === nextHasCompactReadOnlyBody
                    ? current
                    : nextHasCompactReadOnlyBody
            );
        }

        function scheduleMeasure() {
            window.cancelAnimationFrame(animationFrameId);
            animationFrameId = window.requestAnimationFrame(measure);
        }

        scheduleMeasure();

        const resizeObserver = new ResizeObserver(scheduleMeasure);
        resizeObserver.observe(body);

        return () => {
            window.cancelAnimationFrame(animationFrameId);
            resizeObserver.disconnect();
        };
    }, [isEditing, currentValue, readOnlyClassName]);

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

    if (isEditing) {
        const editorActions = (
            <>
                <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="h-8 w-8 rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
                    disabled={isSubmitting}
                    onClick={() => {
                        formRef.current?.requestSubmit();
                    }}
                    aria-label="Save changes"
                    title="Save changes"
                >
                    <Check className="h-4 w-4" />
                </Button>

                <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="h-8 w-8 rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
                    disabled={isSubmitting}
                    onClick={cancelEditing}
                    aria-label="Cancel editing"
                    title="Cancel editing"
                >
                    <X className="h-4 w-4" />
                </Button>

                {editorToolbarActions}
            </>
        );

        return (
            <div className="relative">
                <form ref={formRef} action={handleSubmit}>
                    <CkayfolEditor
                        key={editorKey}
                        taskId={taskId}
                        name={name}
                        defaultValue={currentValue}
                        embedded
                        toolbarActions={editorActions}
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
                        placeholder={placeholder}
                    />

                    {errorMessage ? (
                        <p className="mt-2 px-3 text-sm text-destructive">
                            {errorMessage}
                        </p>
                    ) : null}
                </form>
            </div>
        );
    }

    return (
        <div className="group relative">
            <div className="pointer-events-none sticky top-0 z-30 h-px w-full">
                <div
                    className={[
                        "absolute right-2.5 flex items-center gap-1 opacity-0 transition-opacity pointer-events-auto group-hover:opacity-100 group-hover/comment:opacity-100",
                        readOnlyActionsTopClassName ||
                        (hasCompactReadOnlyBody ? "top-2" : "top-2.5"),
                    ].join(" ")}
                >
                    <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="h-8 w-8 rounded-md border bg-card/90 shadow-sm backdrop-blur hover:bg-muted"
                        onClick={() => {
                            setIsEditing(true);
                            setErrorMessage(null);
                        }}
                        aria-label="Edit content"
                        title="Edit content"
                    >
                        <Pencil className="h-4 w-4" />
                    </Button>

                    {readOnlyToolbarActions}
                </div>
            </div>

            <div
                ref={readOnlyBodyRef}
                className={[
                    "block w-full select-text rounded-md px-3 pb-0 pt-0 pr-14 text-left",
                    readOnlyClassName,
                ].join(" ")}
                onDoubleClick={() => {
                    setIsEditing(true);
                    setErrorMessage(null);
                }}
                title="Double click to edit"
            >
                {isEmpty ? (
                    <div className="ckayfol-empty-readonly-view w-full">
                        <p className="text-sm text-muted-foreground">
                            {emptyText}
                        </p>
                    </div>
                ) : (
                    <CkayfolContentView value={currentValue} />
                )}
            </div>
        </div>
    );
}