import path from "path";

export const LOCAL_UPLOAD_PROVIDER_KEY = "local-upload-storage";

export type AttachmentType = "screenshot" | "video" | "attachment";

export function getUploadDir(): string {
  return process.env.UPLOAD_DIR || "./data/uploads";
}

export function getAttachmentType(mimeType: string): AttachmentType {
  if (mimeType.startsWith("image/")) return "screenshot";
  if (mimeType.startsWith("video/")) return "video";
  return "attachment";
}

export function getAttachmentFolder(type: AttachmentType): string {
  if (type === "screenshot") return "screenshots";
  if (type === "video") return "videos";
  return "attachments";
}

export function sanitizeFileName(fileName: string): string {
  const parsed = path.parse(fileName);

  const safeBase = parsed.name
    .replace(/[^a-zA-Z0-9а-яА-ЯіІїЇєЄґҐ._-]/g, "-")
    .replace(/-+/g, "-")
    .slice(0, 80);

  const safeExt = parsed.ext.replace(/[^a-zA-Z0-9.]/g, "").slice(0, 16);

  return `${safeBase || "file"}${safeExt}`;
}

export function formatBytes(bytes: number): string {
  if (bytes === 0) return "0 B";

  const units = ["B", "KB", "MB", "GB", "TB"];
  const index = Math.floor(Math.log(bytes) / Math.log(1024));
  const value = bytes / Math.pow(1024, index);

  return `${value.toFixed(value >= 10 || index === 0 ? 0 : 1)} ${units[index]}`;
}
