"use client";

import { ClipboardEvent, DragEvent, useRef, useState } from "react";
import { Textarea } from "@/components/ui/textarea";
import { AttachmentRichText } from "@/components/attachments/attachment-rich-text";

type UploadedAttachment = {
  id: number;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  type: string;
};

type AttachmentTextEditorProps = {
  taskId: number;
  name: string;
  defaultValue?: string;
  placeholder?: string;
  rows?: number;
  attachments?: UploadedAttachment[];
  required?: boolean;
};

function buildInlineToken(attachment: UploadedAttachment): string {
  const safeLabel = attachment.fileName.replaceAll("]", ")");

  if (attachment.mimeType.startsWith("image/")) {
    return `![${safeLabel}](attachment:${attachment.id}?w=800)`;
  }

  if (attachment.mimeType.startsWith("video/")) {
    return `[${safeLabel}](attachment:${attachment.id}?w=900)`;
  }

  return `[${safeLabel}](attachment:${attachment.id})`;
}

export function AttachmentTextEditor({
  taskId,
  name,
  defaultValue = "",
  placeholder,
  rows = 5,
  attachments = [],
  required = false,
}: AttachmentTextEditorProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const [value, setValue] = useState(defaultValue);
  const [uploading, setUploading] = useState(false);
  const [localAttachments, setLocalAttachments] = useState<UploadedAttachment[]>(
    []
  );

  const allAttachments = [...attachments, ...localAttachments];

  function insertTextAtCursor(textToInsert: string) {
    const textarea = textareaRef.current;

    if (!textarea) {
      setValue((current) => `${current}\n\n${textToInsert}`);
      return;
    }

    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;

    const before = value.slice(0, start);
    const after = value.slice(end);

    const nextValue = `${before}${textToInsert}${after}`;
    setValue(nextValue);

    window.requestAnimationFrame(() => {
      textarea.focus();
      const cursor = start + textToInsert.length;
      textarea.setSelectionRange(cursor, cursor);
    });
  }

  async function uploadFiles(files: FileList | File[]) {
    const fileArray = Array.from(files);

    if (fileArray.length === 0) return;

    setUploading(true);

    try {
      const uploaded: UploadedAttachment[] = [];
      const tokens: string[] = [];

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
          throw new Error(payload?.error || `Failed to upload ${file.name}`);
        }

        const payload = await response.json();
        const attachment = payload.attachment as UploadedAttachment;

        uploaded.push(attachment);
        tokens.push(buildInlineToken(attachment));
      }

      setLocalAttachments((current) => [...current, ...uploaded]);
      insertTextAtCursor(`\n\n${tokens.join("\n\n")}\n\n`);
    } finally {
      setUploading(false);
    }
  }

  async function handlePaste(event: ClipboardEvent<HTMLTextAreaElement>) {
    const files = event.clipboardData.files;

    if (files.length > 0) {
      event.preventDefault();
      await uploadFiles(files);
    }
  }

  async function handleDrop(event: DragEvent<HTMLTextAreaElement>) {
    const files = event.dataTransfer.files;

    if (files.length > 0) {
      event.preventDefault();
      await uploadFiles(files);
    }
  }

  return (
    <div className="space-y-3">
      <Textarea
        ref={textareaRef}
        name={name}
        value={value}
        onChange={(event) => setValue(event.target.value)}
        onPaste={handlePaste}
        onDrop={handleDrop}
        onDragOver={(event) => event.preventDefault()}
        placeholder={placeholder}
        rows={rows}
        required={required}
      />

      <p className="text-xs text-muted-foreground">
        {uploading
          ? "Uploading file and inserting it into text..."
          : "Paste or drag images/videos/files here to insert them inline."}
      </p>

      {value.trim() ? (
        <div className="rounded-lg border bg-muted/20 p-4">
          <div className="mb-3 text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Live preview
          </div>

          <AttachmentRichText text={value} attachments={allAttachments} />
        </div>
      ) : null}
    </div>
  );
}