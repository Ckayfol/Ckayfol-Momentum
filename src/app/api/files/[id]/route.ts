import { closeSync, createReadStream } from "node:fs";
import { Readable } from "node:stream";
import { eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { db } from "@/db/client";
import { attachments } from "@/db/schema";
import { openAttachmentLocalFile } from "@/lib/server/attachment-storage";

export const runtime = "nodejs";

type FileRouteProps = {
    params: Promise<{
        id: string;
    }>;
};

type ByteRange = {
    start: number;
    end: number;
};

function parseRangeHeader(
    rangeHeader: string,
    fileSize: number
): ByteRange | null {
    const match = rangeHeader.match(
        /^bytes=(\d*)-(\d*)$/
    );

    if (!match) return null;

    const startRaw = match[1];
    const endRaw = match[2];

    if (!startRaw && !endRaw) {
        return null;
    }

    let start: number;
    let end: number;

    if (!startRaw) {
        const suffixLength =
            Number(endRaw);

        if (
            !Number.isInteger(
                suffixLength
            ) ||
            suffixLength <= 0
        ) {
            return null;
        }

        start = Math.max(
            fileSize - suffixLength,
            0
        );

        end = fileSize - 1;
    } else {
        start = Number(startRaw);

        end = endRaw
            ? Number(endRaw)
            : fileSize - 1;
    }

    if (
        !Number.isInteger(start) ||
        !Number.isInteger(end) ||
        start < 0 ||
        end < start ||
        start >= fileSize
    ) {
        return null;
    }

    return {
        start,
        end: Math.min(
            end,
            fileSize - 1
        ),
    };
}

function createFileWebStream(file: string, fd: number, range: ByteRange) {
    return Readable.toWeb(createReadStream(file, { fd, ...range })) as ReadableStream<Uint8Array>;
}

export async function GET(
    request: Request,
    { params }: FileRouteProps
) {
    const { id } = await params;

    const attachmentId =
        Number(id);

    if (
        !Number.isInteger(
            attachmentId
        )
    ) {
        notFound();
    }

    const rows = await db
        .select({
            id: attachments.id,
            fileName:
                attachments.fileName,
            filePath:
                attachments.filePath,
            mimeType:
                attachments.mimeType,
        })
        .from(attachments)
        .where(
            eq(
                attachments.id,
                attachmentId
            )
        )
        .limit(1);

    const attachment =
        rows[0];

    if (!attachment) {
        notFound();
    }

    const encodedFileName = encodeURIComponent(attachment.fileName);
    const opened = openAttachmentLocalFile(attachment.id, attachment.filePath);
    if (opened.status !== "available") {
        return unavailableLocalCopy(opened.status);
    }

    const { file, fd, size: fileSize } = opened;
    const mimeType = opened.mimeType || attachment.mimeType;
    const baseHeaders = {
        "Content-Type": /^[ -~]+$/.test(mimeType) ? mimeType : "application/octet-stream",
        "Content-Disposition": "inline; filename*=UTF-8''" + encodedFileName,
        "Accept-Ranges": "bytes",
        "Cache-Control": "private, no-store",
        "Content-Security-Policy": "sandbox; default-src 'none'",
        "X-Content-Type-Options": "nosniff",
    };

    if (fileSize === 0) {
        closeSync(fd);
        return new Response(null, {
            status: 200,
            headers: {
                ...baseHeaders,
                "Content-Length": "0",
            },
        });
    }

    const rangeHeader =
        request.headers.get("range");

    if (rangeHeader) {
        const range =
            parseRangeHeader(
                rangeHeader,
                fileSize
            );

        if (!range) {
            closeSync(fd);
            return new Response(null, {
                status: 416,
                headers: {
                    ...baseHeaders,

                    "Content-Range":
                        `bytes */${fileSize}`,
                },
            });
        }

        const chunkSize =
            range.end -
            range.start +
            1;

        const stream =
            createFileWebStream(
                file,
                fd,
                range
            );

        return new Response(stream, {
            status: 206,
            headers: {
                ...baseHeaders,

                "Content-Length":
                    String(chunkSize),

                "Content-Range":
                    `bytes ${range.start}-${range.end}/${fileSize}`,
            },
        });
    }

    const stream =
        createFileWebStream(
            file,
            fd,
            {
                start: 0,
                end: fileSize - 1,
            }
        );

    return new Response(stream, {
        status: 200,
        headers: {
            ...baseHeaders,

            "Content-Length":
                String(fileSize),
        },
    });
}

function unavailableLocalCopy(status: "provider_unavailable" | "file_missing" | "no_copy" | "deletion_pending") {
    const errors = {
        provider_unavailable: { error: "A local storage provider is unavailable", code: "PROVIDER_UNAVAILABLE" },
        file_missing: { error: "A verified provider is missing the attachment file", code: "LOCAL_COPY_MISSING" },
        no_copy: { error: "Attachment has no available local copy", code: "ATTACHMENT_NOT_LOCAL" },
        deletion_pending: { error: "Attachment deletion is pending", code: "ATTACHMENT_DELETION_PENDING" },
    };
    return Response.json(errors[status], { status: 409, headers: { "Cache-Control": "private, no-store" } });
}
