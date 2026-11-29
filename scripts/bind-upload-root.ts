import path from "node:path";
import { realpathSync, statSync } from "node:fs";
import { parseArgs } from "node:util";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { eq } from "drizzle-orm";
import { getDatabasePath } from "../src/db/config";
import { storageProviders } from "../src/db/schema";
import { LOCAL_UPLOAD_PROVIDER_KEY } from "../src/lib/files";
import { getConfiguredProviderRoot, readProviderManifest, verifyLocalProvider, writeManagedManifest } from "../src/lib/local-provider-identity";
import { loadAppEnv } from "./load-app-env";

function main() {
    const { values } = parseArgs({ options: { root: { type: "string" } } });
    if (!values.root) throw new Error("Usage: pnpm db:bind-upload-root --root <confirmed legacy upload directory>");
    const root = realpathSync.native(path.resolve(values.root));
    if (!statSync(root).isDirectory()) throw new Error("The confirmed upload root must be a directory");
    loadAppEnv();
    const sqlite = new Database(getDatabasePath(), { fileMustExist: true });
    try {
        sqlite.pragma("foreign_keys = ON");
        const db = drizzle(sqlite);
        db.transaction((tx) => {
            const provider = tx.select().from(storageProviders)
                .where(eq(storageProviders.providerKey, LOCAL_UPLOAD_PROVIDER_KEY)).get();
            if (!provider?.enabled || provider.providerType !== "local_folder") throw new Error("The built-in local storage provider is unavailable");
            if (realpathSync.native(getConfiguredProviderRoot(provider.configJson)) !== root) {
                throw new Error("The supplied directory differs from the database's configured upload root");
            }
            const config = JSON.parse(provider.configJson);
            if (config.identity !== undefined) {
                verifyLocalProvider(provider);
                return;
            }
            const manifest = readProviderManifest(root);
            if (manifest && (manifest.providerKey !== LOCAL_UPLOAD_PROVIDER_KEY || !manifest.identity)) {
                throw new Error("The supplied directory already has a different storage identity");
            }
            const identity = manifest?.identity ?? writeManagedManifest(root);
            tx.update(storageProviders).set({
                configJson: JSON.stringify({ ...config, rootPath: root, identity }),
                updatedAt: new Date().toISOString(),
            }).where(eq(storageProviders.id, provider.id)).run();
        }, { behavior: "immediate" });
    } finally {
        sqlite.close();
    }
    console.log("Verified the built-in upload provider.");
}

try {
    main();
} catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
}
