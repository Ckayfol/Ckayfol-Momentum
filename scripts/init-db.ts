import { randomUUID } from "node:crypto";
import { linkSync, lstatSync, mkdirSync, mkdtempSync, rmSync, unlinkSync } from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { getDatabasePath } from "../src/db/config";
import { storageProviders } from "../src/db/schema";
import { getUploadDir, LOCAL_UPLOAD_PROVIDER_KEY } from "../src/lib/files";
import { providerManifestFileName, readProviderManifest, writeManagedManifest } from "../src/lib/local-provider-identity";
import { applyPublicMigrations, syncPublishedDatabaseDirectory } from "./db-migrations";
import { loadAppEnv } from "./load-app-env";

function assertUnusedDatabasePath(databasePath: string): void {
    for (const suffix of ["", "-wal", "-shm", "-journal"]) {
        if (lstatSync(databasePath + suffix, { throwIfNoEntry: false })) {
            throw new Error(
                "The database or a SQLite sidecar already exists. Use an unused DATABASE_URL for a fresh installation or see the legacy upgrade guide."
            );
        }
    }
}

export function initializeDatabase(
    configuredPath: string,
    configuredUploadRoot: string,
    seed?: (db: ReturnType<typeof applyPublicMigrations>) => void,
): string {
    if (/^(?:file:|:memory:$|[a-z][a-z0-9+.-]*:\/\/)/i.test(configuredPath)) {
        throw new Error("DATABASE_URL must be a local SQLite file path.");
    }

    const databasePath = path.resolve(configuredPath);
    const uploadRoot = path.resolve(configuredUploadRoot);
    const relativeUploadRoot = path.relative(databasePath, path.resolve(uploadRoot));
    if (
        relativeUploadRoot === "" ||
        (!path.isAbsolute(relativeUploadRoot) &&
            relativeUploadRoot !== ".." &&
            !relativeUploadRoot.startsWith(`..${path.sep}`))
    ) {
        throw new Error("UPLOAD_DIR cannot be the database file or a directory inside it.");
    }

    assertUnusedDatabasePath(databasePath);
    const databaseDirectory = path.dirname(databasePath);
    mkdirSync(databaseDirectory, { recursive: true });
    const stagingDirectory = mkdtempSync(path.join(databaseDirectory, ".ckayfol-db-init-"));
    const stagedDatabasePath = path.join(stagingDirectory, "initialization.sqlite");
    const identity = randomUUID();

    try {
        const sqlite = new Database(stagedDatabasePath);
        try {
            const db = applyPublicMigrations(sqlite);

            const now = new Date().toISOString();
            db.insert(storageProviders).values({
                providerKey: LOCAL_UPLOAD_PROVIDER_KEY,
                name: "Local Upload Storage",
                providerType: "local_folder",
                role: "primary",
                enabled: true,
                priority: 0,
                configJson: JSON.stringify({ rootPath: uploadRoot, managed: true, detachable: false, identity }),
                createdAt: now,
                updatedAt: now,
            }).run();
            seed?.(db);

            if (sqlite.prepare("PRAGMA foreign_key_check").all().length > 0) {
                throw new Error("The initialized database failed SQLite foreign key validation.");
            }
        } finally {
            sqlite.close();
        }

        mkdirSync(uploadRoot, { recursive: true });
        assertUnusedDatabasePath(databasePath);
        // An already bound root is exclusive to its existing database.
        writeManagedManifest(uploadRoot, identity);
        try {
            linkSync(stagedDatabasePath, databasePath);
        } catch (error) {
            if (readProviderManifest(uploadRoot)?.identity === identity) {
                unlinkSync(path.join(uploadRoot, providerManifestFileName));
            }
            throw error;
        }
        syncPublishedDatabaseDirectory(databasePath);
        return databasePath;
    } finally {
        rmSync(stagingDirectory, { recursive: true, force: true });
    }
}

if (require.main === module) {
    try {
        loadAppEnv();
        const databasePath = initializeDatabase(getDatabasePath(), getUploadDir());
        console.log(`Initialized Ckayfol Momentum database at ${databasePath}`);
    } catch (error) {
        console.error(error instanceof Error ? error.message : error);
        process.exitCode = 1;
    }
}
