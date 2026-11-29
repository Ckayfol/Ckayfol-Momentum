"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
    createExternalFolderProvider,
    testStorageProviderConnection,
} from "@/lib/server/storage-provider-management";

function getMessage(error: unknown): string {
    if (error instanceof Error) {
        return error.message;
    }

    return "Storage provider operation failed";
}

function getSettingsUrl(
    status: "success" | "error",
    message: string
): string {
    const params = new URLSearchParams({
        status,
        message,
    });

    return `/settings?${params.toString()}`;
}

export async function createStorageProvider(
    formData: FormData
) {
    let status: "success" | "error" = "success";
    let message = "Storage provider created";

    try {
        const priority = Number(
            String(
                formData.get("priority") ||
                "100"
            )
        );

        await createExternalFolderProvider({
            name: String(
                formData.get("name") || ""
            ),

            rootPath: String(
                formData.get("rootPath") || ""
            ),

            role: String(
                formData.get("role") ||
                "archive"
            ),

            priority,

            detachable:
                formData.get("detachable") ===
                "on",
        });

        revalidatePath("/settings");
    } catch (error) {
        status = "error";
        message = getMessage(error);
    }

    redirect(
        getSettingsUrl(
            status,
            message
        )
    );
}

export async function testStorageProvider(providerId: number) {
    let status: "success" | "error" = "success";
    let message = "";

    try {
        const rootPath =
            await testStorageProviderConnection(
                providerId
            );

        message =
            `Connection successful: ${rootPath}`;

        revalidatePath("/settings");
    } catch (error) {
        status = "error";
        message = getMessage(error);
    }

    redirect(
        getSettingsUrl(
            status,
            message
        )
    );
}
