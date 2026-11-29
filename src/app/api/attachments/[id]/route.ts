import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { notFound } from "next/navigation";
import { db } from "@/db/client";
import { revalidatePath } from "next/cache";
import { AttachmentStillReferenced, deleteAttachmentEverywhere } from "@/lib/server/delete-attachment";
import { attachments } from "@/db/schema";

type AttachmentMetadataRouteProps = {
    params: Promise<{
        id: string;
    }>;
};

export async function GET(
    _request: Request,
    { params }: AttachmentMetadataRouteProps
) {
    const { id } = await params;
    const attachmentId = Number(id);

    if (!Number.isInteger(attachmentId)) {
        notFound();
    }

    const rows = await db
        .select({
            id: attachments.id,
            fileName: attachments.fileName,
            mimeType: attachments.mimeType,
            sizeBytes: attachments.sizeBytes,
            type: attachments.type,
            description: attachments.description,
            createdAt: attachments.createdAt,
            updatedAt: attachments.updatedAt,
        })
        .from(attachments)
        .where(eq(attachments.id, attachmentId))
        .limit(1);

    const attachment = rows[0];

    if (!attachment) {
        notFound();
    }

    return NextResponse.json(
        {
            attachment: {
                ...attachment,
                fileUrl: `/api/files/${attachment.id}?v=${encodeURIComponent(
                    attachment.updatedAt
                )}`,
            },
        },
        {
            headers: {
                "Cache-Control": "private, max-age=60",
            },
        }
    );
}

export async function DELETE(
    request: Request,
    { params }: AttachmentMetadataRouteProps
) {
    const { id } = await params;
    const attachmentId = Number(id);

    if (!Number.isInteger(attachmentId)) {
        return NextResponse.json(
            { error: "Invalid attachment id" },
            { status: 400 }
        );
    }

    try {
        const onlyIfUnreferenced = new URL(request.url).searchParams.get("unreferenced") === "1";
        const taskId = await deleteAttachmentEverywhere(attachmentId, undefined, onlyIfUnreferenced);

        revalidatePath(`/tasks/${taskId}`);
        revalidatePath("/tasks");
        revalidatePath("/dashboard");

        return NextResponse.json({
            ok: true,
            taskId,
        });
    } catch (error) {
        return NextResponse.json(
            {
                error:
                    error instanceof Error
                        ? error.message
                        : "Failed to delete attachment",
            },
            { status: error instanceof AttachmentStillReferenced ? 409 : 400 }
        );
    }
}
