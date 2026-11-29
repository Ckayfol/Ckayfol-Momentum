"use client";

import { ClipboardEvent, DragEvent, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";

type GlobalAttachmentDropzoneProps = {
    taskId: number;
};

export function GlobalAttachmentDropzone({
    taskId,
}: GlobalAttachmentDropzoneProps) {
    const router = useRouter();
    const inputRef = useRef<HTMLInputElement | null>(null);
    const [uploading, setUploading] = useState(false);

    async function uploadFiles(files: FileList | File[]) {
        const fileArray = Array.from(files);

        if (fileArray.length === 0) return;

        setUploading(true);

        try {
            for (const file of fileArray) {
                const formData = new FormData();
                formData.append("taskId", String(taskId));
                formData.append("file", file);

                const response = await fetch("/api/attachments/upload", {
                    method: "POST",
                    body: formData,
                });

                if (!response.ok) {
                    const payload = await response.json().catch(() => null);
                    throw new Error(
                        payload?.error || `Failed to upload ${file.name}`
                    );
                }
            }

            router.refresh();
        } finally {
            setUploading(false);
        }
    }

    async function handlePaste(event: ClipboardEvent<HTMLDivElement>) {
        const files = event.clipboardData.files;

        if (files.length > 0) {
            event.preventDefault();
            await uploadFiles(files);
        }
    }

    async function handleDrop(event: DragEvent<HTMLDivElement>) {
        const files = event.dataTransfer.files;

        if (files.length > 0) {
            event.preventDefault();
            await uploadFiles(files);
        }
    }

    return (
        <div
            tabIndex={0}
            onPaste={handlePaste}
            onDrop={handleDrop}
            onDragOver={(event) => event.preventDefault()}
            className="rounded-lg border border-dashed px-4 py-3 outline-none transition-colors focus:border-foreground"
        >
            <input
                ref={inputRef}
                type="file"
                multiple
                className="hidden"
                onChange={(event) => {
                    if (event.target.files) {
                        void uploadFiles(event.target.files);
                        event.target.value = "";
                    }
                }}
            />

            <div className="flex flex-col items-center gap-2 text-center">
                <div className="text-sm font-medium">
                    Drop, paste, or choose files
                </div>

                <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={uploading}
                    onClick={() => inputRef.current?.click()}
                >
                    {uploading ? "Uploading..." : "Choose files"}
                </Button>
            </div>
        </div>
    );
}