import "server-only";

import { randomUUID } from "node:crypto";
import {
    access,
    mkdir,
    stat,
    unlink,
    writeFile,
} from "node:fs/promises";
import { constants } from "node:fs";
import path from "node:path";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db/client";
import {
    attachmentStorageObjects,
    storageProviders,
} from "@/db/schema";
import { nowIso } from "@/lib/dates";
import { LOCAL_UPLOAD_PROVIDER_KEY } from "@/lib/files";

import {
    providerManifestFileName, ProviderUnavailable, readProviderManifest,
    type ProviderManifest, type ProviderRecord, verifyLocalProvider,
} from "@/lib/local-provider-identity";

type LocalFolderProviderConfig = {
    rootPath: string;
    detachable: boolean;
    managed: boolean;
};

export type StorageProviderStatus =
    | "available"
    | "offline"
    | "invalid"
    | "disabled";

export type StorageProviderSettingsItem = {
    id: number;
    providerKey: string;
    name: string;
    providerType: string;
    role: string;
    enabled: boolean;
    priority: number;

    rootPath: string | null;
    detachable: boolean;
    managed: boolean;

    storageObjectCount: number;

    isSystem: boolean;

    status: StorageProviderStatus;
    statusMessage: string;
};

function parseLocalFolderProviderConfig(
    providerName: string,
    configJson: string
): LocalFolderProviderConfig {
    let parsed: unknown;

    try {
        parsed = JSON.parse(configJson);
    } catch {
        throw new Error(
            `Provider "${providerName}" has invalid configuration`
        );
    }

    if (!parsed || typeof parsed !== "object") {
        throw new Error(
            `Provider "${providerName}" has invalid configuration`
        );
    }

    const config = parsed as Record<string, unknown>;

    if (
        typeof config.rootPath !== "string" ||
        !config.rootPath.trim()
    ) {
        throw new Error(
            `Provider "${providerName}" has no root folder`
        );
    }

    return {
        rootPath: path.resolve(config.rootPath),
        detachable: config.detachable === true,
        managed: config.managed === true,
    };
}

function getManifestPath(rootPath: string): string {
    return path.join(
        path.resolve(rootPath),
        providerManifestFileName
    );
}

async function performWriteTest(rootPath: string): Promise<void> {
    const testPath = path.join(
        path.resolve(rootPath),
        `.ckayfol-write-test-${randomUUID()}`
    );

    try {
        await writeFile(
            testPath,
            "ok",
            "utf8"
        );
    } finally {
        try {
            await unlink(testPath);
        } catch {
            // Best effort cleanup.
        }
    }
}

function getProviderStatus(provider: ProviderRecord & { name: string }) {
    let config: LocalFolderProviderConfig;
    try {
        config = parseLocalFolderProviderConfig(provider.name, provider.configJson);
    } catch (error) {
        return {
            status: "invalid" as const,
            statusMessage: error instanceof Error ? error.message : "Invalid provider configuration",
            rootPath: null, detachable: false, managed: false,
        };
    }

    try {
        verifyLocalProvider(provider);
        return { ...config, status: "available" as const, statusMessage: "Storage is available" };
    } catch (error) {
        return {
            ...config,
            status: error instanceof ProviderUnavailable ? error.status : "invalid" as const,
            statusMessage: error instanceof Error ? error.message : "Unable to verify storage provider",
        };
    }
}

export async function getStorageProvidersForSettings(): Promise<
    StorageProviderSettingsItem[]
> {
    const providers = await db
        .select()
        .from(storageProviders)
        .orderBy(
            storageProviders.priority,
            storageProviders.id
        );

    const countRows = await db
        .select({
            providerId: attachmentStorageObjects.providerId,
            count: sql<number>`count(*)`,
        })
        .from(attachmentStorageObjects)
        .groupBy(
            attachmentStorageObjects.providerId
        );

    const counts = new Map<number, number>(
        countRows.map((row) => [
            row.providerId,
            Number(row.count),
        ])
    );

    return providers.map((provider) => {
        const state = getProviderStatus(provider);
        return {
            id: provider.id,
            providerKey: provider.providerKey,
            name: provider.name,
            providerType: provider.providerType,
            role: provider.role,
            enabled: provider.enabled,
            priority: provider.priority,
            ...state,
            storageObjectCount: counts.get(provider.id) ?? 0,
            isSystem: provider.providerKey === LOCAL_UPLOAD_PROVIDER_KEY,
        };
    });
}

export async function createExternalFolderProvider(
    input: {
        name: string;
        rootPath: string;
        role: string;
        priority: number;
        detachable: boolean;
    }
): Promise<number> {
    const name = input.name.trim();
    const rootPath = input.rootPath.trim();

    if (!name) {
        throw new Error("Provider name is required");
    }

    if (!rootPath) {
        throw new Error("Root folder is required");
    }

    if (
        !["archive", "backup", "mirror", "primary"].includes(
            input.role
        )
    ) {
        throw new Error("Invalid provider role");
    }

    if (
        !Number.isInteger(input.priority) ||
        input.priority < 0 ||
        input.priority > 10000
    ) {
        throw new Error(
            "Priority must be between 0 and 10000"
        );
    }

    const absoluteRoot = path.resolve(rootPath);

    await mkdir(
        absoluteRoot,
        {
            recursive: true,
        }
    );

    const rootStat = await stat(
        absoluteRoot
    );

    if (!rootStat.isDirectory()) {
        throw new Error(
            "Storage root is not a directory"
        );
    }

    await access(
        absoluteRoot,
        constants.R_OK | constants.W_OK
    );

    const existingManifest = readProviderManifest(
        absoluteRoot
    );

    if (existingManifest) {
        throw new Error(
            `This folder already belongs to storage provider "${existingManifest.name}"`
        );
    }

    await performWriteTest(
        absoluteRoot
    );

    const providerKey =
        `folder-${randomUUID()}`;

    const now = nowIso();

    const manifest: ProviderManifest = {
        schemaVersion: 1,
        providerKey,
        name,
        createdAt: now,
    };

    const manifestPath =
        getManifestPath(
            absoluteRoot
        );

    await writeFile(
        manifestPath,
        JSON.stringify(
            manifest,
            null,
            2
        ),
        { encoding: "utf8", flag: "wx" }
    );

    try {
        const inserted = await db
            .insert(storageProviders)
            .values({
                providerKey,
                name,
                providerType: "local_folder",
                role: input.role,
                enabled: true,
                priority: input.priority,

                configJson: JSON.stringify({
                    rootPath: absoluteRoot,
                    detachable: input.detachable,
                    managed: false,
                }),

                credentialsRef: null,

                createdAt: now,
                updatedAt: now,
            })
            .returning({
                id: storageProviders.id,
            });

        if (!inserted[0]) {
            throw new Error(
                "Failed to create storage provider"
            );
        }

        return inserted[0].id;
    } catch (error) {
        try {
            await unlink(
                manifestPath
            );
        } catch {
            // Best effort rollback.
        }

        throw error;
    }
}

export async function testStorageProviderConnection(
    providerId: number
): Promise<string> {
    const rows = await db
        .select()
        .from(storageProviders)
        .where(
            eq(
                storageProviders.id,
                providerId
            )
        )
        .limit(1);

    const provider = rows[0];

    if (!provider) {
        throw new Error(
            "Storage provider not found"
        );
    }

    const { root } = verifyLocalProvider(provider);
    await performWriteTest(root);
    return root;
}
