import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/db/client";
import { tasks } from "@/db/schema";
import { nowIso } from "@/lib/dates";
import { createLocalAttachment } from "@/lib/server/attachment-storage";

export async function POST(request: Request) {
    const formData =
        await request.formData();

    const taskIdRaw = String(
        formData.get("taskId") || ""
    );

    const taskId = Number(taskIdRaw);

    const file =
        formData.get("file");

    const description = String(
        formData.get("description") || ""
    ).trim();

    const sourceRaw = String(
        formData.get("source") || "manual"
    );

    const source =
        sourceRaw === "inline"
            ? "inline"
            : "manual";

    if (!Number.isInteger(taskId)) {
        return NextResponse.json(
            {
                error: "Invalid taskId",
            },
            {
                status: 400,
            }
        );
    }

    if (!(file instanceof File)) {
        return NextResponse.json(
            {
                error: "File is required",
            },
            {
                status: 400,
            }
        );
    }

    if (file.size <= 0) {
        return NextResponse.json(
            {
                error: "File is empty",
            },
            {
                status: 400,
            }
        );
    }

    const taskRows = await db
        .select({
            id: tasks.id,
        })
        .from(tasks)
        .where(eq(tasks.id, taskId))
        .limit(1);

    if (!taskRows[0]) {
        return NextResponse.json(
            {
                error: "Task not found",
            },
            {
                status: 404,
            }
        );
    }

    const now = nowIso();

    const attachment =
        await createLocalAttachment({
            taskId,
            file,
            description,
            source,
            now,
        });

    return NextResponse.json({
        attachment,
    });
}
