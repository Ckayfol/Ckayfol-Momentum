import { constants, copyFileSync, linkSync, lstatSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";
import Database from "better-sqlite3";
import { applyPublicMigrations, syncPublishedDatabaseDirectory } from "./db-migrations";
import { copyLegacyData } from "./legacy-upgrade-data";
import { checkIntegrity, inspectLegacySchema, UpgradeError } from "./legacy-upgrade-schema";

const sidecars = ["-wal", "-shm", "-journal"];

function databasePath(value: string) {
    if (!value.trim() || /^(?:file:|:memory:$|[a-z][a-z0-9+.-]*:\/\/)/i.test(value)) {
        throw new UpgradeError("Database arguments must be local SQLite file paths.");
    }
    return path.resolve(value);
}

function hasSidecar(file: string) {
    return sidecars.some((suffix) => lstatSync(file + suffix, { throwIfNoEntry: false }));
}

function requireUnusedOutput(file: string) {
    if (lstatSync(file, { throwIfNoEntry: false }) || hasSidecar(file)) {
        throw new UpgradeError("The output file or one of its SQLite sidecars already exists.");
    }
}

function snapshotSource(source: string, snapshot: string) {
    if (hasSidecar(source)) {
        throw new UpgradeError("Source has SQLite sidecars. Supply a closed, standalone backup.");
    }
    const before = lstatSync(source, { bigint: true, throwIfNoEntry: false });
    if (!before?.isFile()) throw new UpgradeError("Source must be a regular offline SQLite backup file.");

    copyFileSync(source, snapshot, constants.COPYFILE_EXCL);
    const after = lstatSync(source, { bigint: true, throwIfNoEntry: false });
    if (!after?.isFile() || before.dev !== after.dev || before.ino !== after.ino ||
        before.size !== after.size || before.mtimeNs !== after.mtimeNs || before.ctimeNs !== after.ctimeNs ||
        hasSidecar(source)) {
        throw new UpgradeError("Source changed during snapshot creation. Use a standalone offline backup.");
    }
}

function main() {
    const { values } = parseArgs({
        options: {
            source: { type: "string" },
            output: { type: "string" },
            "dry-run": { type: "boolean" },
            "upload-root": { type: "string" },
            "legacy-cwd": { type: "string" },
            "legacy-migrations": { type: "string" },
            help: { type: "boolean" },
        },
        strict: true,
    });
    if (values.help) {
        console.log("Usage: pnpm db:upgrade --source <offline-backup> (--dry-run | --output <new-db>) [--upload-root <path>] [--legacy-cwd <path>] [--legacy-migrations <archive-directory>]");
        return;
    }
    if (!values.source || Boolean(values.output) === Boolean(values["dry-run"])) {
        throw new UpgradeError("Specify --source and exactly one of --dry-run or --output. Use --help for details.");
    }

    const sourcePath = databasePath(values.source);
    const output = values.output ? databasePath(values.output) : undefined;
    if (output) requireUnusedOutput(output);

    // Open only the disposable copy in SQLite, so even SQLite recovery files stay off the source path.
    const scratch = mkdtempSync(path.join(tmpdir(), ".ckayfol-db-upgrade-"));
    let staging: string | undefined;
    try {
        const snapshot = path.join(scratch, "source.sqlite");
        snapshotSource(sourcePath, snapshot);
        if (output) {
            mkdirSync(path.dirname(output), { recursive: true });
            staging = mkdtempSync(path.join(path.dirname(output), ".ckayfol-db-upgrade-"));
        }
        const stagedDatabase = path.join(staging ?? scratch, "upgraded.sqlite");
        const source = new Database(snapshot, { readonly: true, fileMustExist: true });
        let report;
        try {
            source.pragma("trusted_schema = OFF");
            const target = new Database(stagedDatabase);
            try {
                applyPublicMigrations(target);
                const schema = inspectLegacySchema(source, target, values["legacy-migrations"]);
                checkIntegrity(source, "Source");
                const data = copyLegacyData(source, target, schema, {
                    legacyCwd: path.resolve(values["legacy-cwd"] ?? process.cwd()),
                    pinRelativeRoots: values["legacy-cwd"] !== undefined,
                    uploadRoot: values["upload-root"],
                });
                report = {
                    mode: output ? "upgrade" : "dry-run",
                    journal: schema.journal,
                    sourceTables: [...schema.sourceTables.keys()],
                    ...data,
                };
            } finally {
                target.close();
            }
        } finally {
            source.close();
        }

        if (hasSidecar(stagedDatabase)) throw new UpgradeError("The staged database has an unexpected SQLite sidecar.");
        if (output) {
            requireUnusedOutput(output);
            // A hard link makes the complete database visible atomically and cannot replace another file.
            linkSync(stagedDatabase, output);
            syncPublishedDatabaseDirectory(output);
        }
        console.log(JSON.stringify(report, null, 2));
    } finally {
        try {
            if (staging) rmSync(staging, { recursive: true, force: true });
        } finally {
            rmSync(scratch, { recursive: true, force: true });
        }
    }
}

try {
    main();
} catch (error) {
    const code = (error as { code?: unknown })?.code;
    console.error(error instanceof UpgradeError ? error.message :
        typeof code === "string" ? "Upgrade failed (" + code + ")." : "Upgrade failed.");
    process.exitCode = 1;
}
