"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Pencil, RefreshCw, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { formatBytes } from "@/lib/files";

type AttachmentItem = {
    id: number;
    fileName: string;
    mimeType: string;
    sizeBytes: number;
    type: string;
    description: string;
    updatedAt: string;
};

type ServerFormAction = (formData: FormData) => void | Promise<void>;

type AttachmentManagementItemProps = {
    attachment: AttachmentItem;
    replaceAction: ServerFormAction;
    updateDescriptionAction: ServerFormAction;
    deleteAction: ServerFormAction;
};

function getErrorMessage(error: unknown): string {
    if (error instanceof Error) return error.message;
    return "Action failed";
}

export function AttachmentManagementItem({
    attachment,
    replaceAction,
    updateDescriptionAction,
    deleteAction,
}: AttachmentManagementItemProps) {
    const router = useRouter();

    const replaceFormRef = useRef<HTMLFormElement | null>(null);
    const fileInputRef = useRef<HTMLInputElement | null>(null);

    const [isEditingDescription, setIsEditingDescription] = useState(false);
    const [description, setDescription] = useState(attachment.description || "");
    const [isReplacing, setIsReplacing] = useState(false);
    const [isSavingDescription, setIsSavingDescription] = useState(false);
    const [errorMessage, setErrorMessage] = useState<string | null>(null);

    const fileUrl = `/api/files/${attachment.id}?v=${encodeURIComponent(
        attachment.updatedAt
    )}`;

    const isImage = attachment.mimeType.startsWith("image/");
    const isVideo = attachment.mimeType.startsWith("video/");

    async function handleReplace(formData: FormData) {
        setIsReplacing(true);
        setErrorMessage(null);

        try {
            await replaceAction(formData);
            router.refresh();
        } catch (error) {
            setErrorMessage(getErrorMessage(error));
        } finally {
            setIsReplacing(false);
        }
    }

    async function handleUpdateDescription(formData: FormData) {
        const nextDescription = String(formData.get("description") || "");

        setIsSavingDescription(true);
        setErrorMessage(null);

        try {
            await updateDescriptionAction(formData);
            setDescription(nextDescription);
            setIsEditingDescription(false);
            router.refresh();
        } catch (error) {
            setErrorMessage(getErrorMessage(error));
        } finally {
            setIsSavingDescription(false);
        }
    }

    async function handleDelete(formData: FormData) {
        setErrorMessage(null);

        try {
            await deleteAction(formData);
            router.refresh();
        } catch (error) {
            setErrorMessage(getErrorMessage(error));
        }
    }

    return (
        <div className="rounded-lg border bg-background p-3">
            <div className="space-y-3">
                <div className="space-y-2">
                    <div className="min-w-0">
                        <div
                            className="break-words text-sm font-medium leading-5"
                            title={attachment.fileName}
                        >
                            {attachment.fileName}
                        </div>

                        <div className="mt-0.5 text-xs leading-5 text-muted-foreground">
                            ID #{attachment.id} · {attachment.type} ·{" "}
                            {formatBytes(attachment.sizeBytes)}
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        <Button variant="outline" size="sm" asChild>
                            <a href={fileUrl} target="_blank" rel="noreferrer">
                                Open
                            </a>
                        </Button>

                        <form ref={replaceFormRef} action={handleReplace}>
                            <input
                                ref={fileInputRef}
                                type="file"
                                name="file"
                                className="hidden"
                                onChange={() => {
                                    replaceFormRef.current?.requestSubmit();
                                }}
                            />

                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={isReplacing}
                                onClick={() => fileInputRef.current?.click()}
                            >
                                <RefreshCw className="mr-2 h-4 w-4" />
                                {isReplacing ? "Replacing..." : "Replace"}
                            </Button>
                        </form>

                        <form action={handleDelete}>
                            <Button
                                type="submit"
                                variant="destructive"
                                size="sm"
                            >
                                <Trash2 className="mr-2 h-4 w-4" />
                                Delete
                            </Button>
                        </form>
                    </div>
                </div>

                {isEditingDescription ? (
                    <form action={handleUpdateDescription} className="space-y-2">
                        <Textarea
                            name="description"
                            value={description}
                            onChange={(event) =>
                                setDescription(event.target.value)
                            }
                            rows={3}
                            placeholder="Attachment description"
                        />

                        <div className="flex justify-end gap-2">
                            <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={isSavingDescription}
                                onClick={() => {
                                    setDescription(
                                        attachment.description || ""
                                    );
                                    setIsEditingDescription(false);
                                }}
                            >
                                <X className="mr-2 h-4 w-4" />
                                Cancel
                            </Button>

                            <Button
                                type="submit"
                                size="sm"
                                disabled={isSavingDescription}
                            >
                                {isSavingDescription ? "Saving..." : "Save"}
                            </Button>
                        </div>
                    </form>
                ) : (
                    <div className="group relative rounded-md border border-transparent bg-muted/10 px-3 py-2 pr-10 hover:border-border hover:bg-muted/20">
                        <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="absolute right-1 top-1 h-7 w-7 opacity-0 transition-opacity group-hover:opacity-100"
                            onClick={() => setIsEditingDescription(true)}
                            aria-label="Edit attachment description"
                            title="Edit attachment description"
                        >
                            <Pencil className="h-4 w-4" />
                        </Button>

                        {description ? (
                            <p className="whitespace-pre-wrap break-words text-sm leading-5">
                                {description}
                            </p>
                        ) : (
                            <p className="text-sm leading-5 text-muted-foreground">
                                No description
                            </p>
                        )}
                    </div>
                )}

                {errorMessage ? (
                    <p className="text-sm text-destructive">{errorMessage}</p>
                ) : null}

                {isImage ? (
                    <a href={fileUrl} target="_blank" rel="noreferrer">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                            src={fileUrl}
                            alt={attachment.fileName}
                            className="max-h-96 w-full rounded-md border object-contain"
                        />
                    </a>
                ) : null}

                {isVideo ? (
                    <video
                        src={fileUrl}
                        controls
                        preload="metadata"
                        className="max-h-96 w-full rounded-md border"
                    />
                ) : null}

                {!isImage && !isVideo ? (
                    <div className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">
                        Preview is not available for this file type. Use Open to
                        view or download it.
                    </div>
                ) : null}
            </div>
        </div>
    );
}