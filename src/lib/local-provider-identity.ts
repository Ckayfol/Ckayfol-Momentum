import { lstatSync, readFileSync, realpathSync, statSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { LOCAL_UPLOAD_PROVIDER_KEY } from "./files";

export const providerManifestFileName = ".ckayfol-storage-provider.json";

export type ProviderManifest = {
    schemaVersion: 1;
    providerKey: string;
    name: string;
    createdAt: string;
    identity?: string;
};

export type ProviderRecord = {
    id: number;
    providerKey: string;
    providerType: string;
    enabled: boolean;
    configJson: string;
};

export class ProviderUnavailable extends Error {
    constructor(message: string, readonly status: "offline" | "disabled" | "invalid") {
        super(message);
    }
}

export function isMissing(error: unknown) {
    return (error as NodeJS.ErrnoException)?.code === "ENOENT";
}

export function getConfiguredProviderRoot(configJson: string): string {
    const config = JSON.parse(configJson);
    if (typeof config?.rootPath !== "string" || !config.rootPath || config.rootPath.includes("\0")) {
        throw new Error("Storage provider has no valid root directory");
    }
    return path.resolve(config.rootPath);
}

export function readProviderManifest(root: string): ProviderManifest | null {
    const file = path.join(root, providerManifestFileName);
    try {
        if (!lstatSync(file).isFile()) throw new Error("Provider manifest must be a regular file");
        const manifest = JSON.parse(readFileSync(file, "utf8"));
        if (manifest?.schemaVersion !== 1 || typeof manifest.providerKey !== "string") {
            throw new Error("Invalid Ckayfol storage provider manifest");
        }
        return manifest;
    } catch (error) {
        if (isMissing(error)) return null;
        throw error;
    }
}

export function writeManagedManifest(root: string, identity = randomUUID(), now = new Date().toISOString()) {
    writeFileSync(path.join(root, providerManifestFileName), JSON.stringify({
        schemaVersion: 1,
        providerKey: LOCAL_UPLOAD_PROVIDER_KEY,
        name: "Local Upload Storage",
        createdAt: now,
        identity,
    }), { flag: "wx", flush: true });
    return identity;
}

export function verifyLocalProvider(provider: ProviderRecord) {
    if (!provider.enabled) throw new ProviderUnavailable("Storage provider is disabled", "disabled");
    if (provider.providerType !== "local_folder") {
        throw new ProviderUnavailable("Storage provider type is unsupported", "invalid");
    }

    let configuredRoot: string;
    let root: string;
    try {
        configuredRoot = getConfiguredProviderRoot(provider.configJson);
        if (!statSync(configuredRoot).isDirectory()) throw new Error("Storage provider root is not a directory");
        root = realpathSync.native(configuredRoot);
    } catch (error) {
        const code = (error as NodeJS.ErrnoException)?.code;
        if (code) throw new ProviderUnavailable("Storage provider root is unavailable", "offline");
        throw new ProviderUnavailable("Storage provider root configuration is invalid", "invalid");
    }

    let manifest: ProviderManifest | null;
    try {
        manifest = readProviderManifest(root);
    } catch {
        throw new ProviderUnavailable("Storage provider manifest cannot be verified", "invalid");
    }
    if (provider.providerKey === LOCAL_UPLOAD_PROVIDER_KEY) {
        const { identity } = JSON.parse(provider.configJson);
        if (typeof identity !== "string" || !identity) {
            throw new ProviderUnavailable("Confirm the managed storage provider with db:bind-upload-root", "invalid");
        }
        if (manifest?.identity !== identity) {
            throw new ProviderUnavailable("Managed storage provider identity does not match", "invalid");
        }
    }
    if (manifest?.providerKey !== provider.providerKey) {
        throw new ProviderUnavailable("Storage provider manifest is missing or its key does not match", "invalid");
    }
    return { configuredRoot, root };
}

export function providerObjectPath(root: string, objectPath: string) {
    const segments = objectPath.split(/[\\/]/);
    if (!objectPath.trim() || objectPath.includes("\0") || path.win32.isAbsolute(objectPath) ||
        path.posix.isAbsolute(objectPath) || /^[a-z]:/i.test(objectPath) ||
        segments.some((segment) => segment === ".." || segment.toLowerCase().startsWith(".ckayfol-") ||
            (path.sep === "\\" && (segment.includes(":") || /[. ]$/.test(segment) && segment !== ".")))) {
        throw new Error("Invalid provider-relative object path");
    }
    const resolved = path.resolve(root, ...segments);
    if (!path.relative(root, resolved)) throw new Error("Object path must name a file");
    return resolved;
}

export function existingProviderFile(root: string, objectPath: string) {
    const file = providerObjectPath(root, objectPath);
    const segments = path.relative(root, file).split(path.sep);
    let current = root;
    try {
        for (const [index, segment] of segments.entries()) {
            current = path.join(current, segment);
            const entry = lstatSync(current);
            if (index === segments.length - 1 ? !entry.isFile() : !entry.isDirectory()) {
                throw new Error("Storage object must be a regular file under its provider");
            }
        }
        return file;
    } catch (error) {
        if (isMissing(error)) return null;
        throw error;
    }
}
