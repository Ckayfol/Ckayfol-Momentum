import {
    Database,
    HardDrive,
    Plus,
    RefreshCw,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
    createStorageProvider,
    testStorageProvider,
} from "@/app/settings/actions";
import {
    getStorageProvidersForSettings,
    type StorageProviderStatus,
} from "@/lib/server/storage-provider-management";

type SettingsPageProps = {
    searchParams: Promise<{
        status?: string;
        message?: string;
    }>;
};

function getStatusClass(
    status: StorageProviderStatus
): string {
    if (status === "available") {
        return "border-green-500/30 bg-green-500/10";
    }

    if (status === "offline") {
        return "border-yellow-500/30 bg-yellow-500/10";
    }

    if (status === "disabled") {
        return "border-border bg-muted";
    }

    return "border-destructive/30 bg-destructive/10";
}

const inputClass =
    "h-9 w-full rounded-md border bg-background px-3 text-sm";

export default async function SettingsPage({
    searchParams,
}: SettingsPageProps) {
    const providers =
        await getStorageProvidersForSettings();

    const params =
        await searchParams;

    const message =
        typeof params.message === "string"
            ? params.message
            : "";

    const isError =
        params.status === "error";

    return (
        <div className="mx-auto max-w-5xl space-y-6">
            <div>
                <h1 className="text-2xl font-semibold">
                    Settings
                </h1>

                <p className="mt-1 text-sm text-muted-foreground">
                    Application and storage configuration.
                </p>
            </div>

            {message ? (
                <div
                    className={
                        isError
                            ? "rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive"
                            : "rounded-lg border border-green-500/30 bg-green-500/10 px-4 py-3 text-sm"
                    }
                >
                    {message}
                </div>
            ) : null}

            <section className="space-y-3">
                <div>
                    <h2 className="text-lg font-semibold">
                        Storage Providers
                    </h2>

                    <p className="text-sm text-muted-foreground">
                        Locations where attachment copies can be stored.
                    </p>
                </div>

                {providers.map(
                    (provider) => (
                        <div
                            key={provider.id}
                            className="rounded-xl border bg-card p-4"
                        >
                            <div className="flex flex-wrap items-start justify-between gap-4">
                                <div className="flex gap-3">
                                    <div className="rounded-lg border bg-muted/30 p-2">
                                        {provider.isSystem ? (
                                            <Database className="h-5 w-5" />
                                        ) : (
                                            <HardDrive className="h-5 w-5" />
                                        )}
                                    </div>

                                    <div>
                                        <div className="flex flex-wrap items-center gap-2">
                                            <div className="font-medium">
                                                {provider.name}
                                            </div>

                                            {provider.isSystem ? (
                                                <span className="rounded-full border px-2 py-0.5 text-xs text-muted-foreground">
                                                    System
                                                </span>
                                            ) : null}

                                            <span
                                                className={`rounded-full border px-2 py-0.5 text-xs ${getStatusClass(
                                                    provider.status
                                                )}`}
                                            >
                                                {provider.status}
                                            </span>
                                        </div>

                                        <div className="mt-1 text-sm text-muted-foreground">
                                            {provider.statusMessage}
                                        </div>

                                        <div className="mt-1 break-all font-mono text-xs text-muted-foreground">
                                            {provider.rootPath ||
                                                "No root folder"}
                                        </div>
                                    </div>
                                </div>

                                <div className="text-right text-xs text-muted-foreground">
                                    <div>
                                        {provider.storageObjectCount} storage objects
                                    </div>

                                    <div>
                                        Role: {provider.role}
                                    </div>

                                    <div>
                                        Priority: {provider.priority}
                                    </div>
                                </div>
                            </div>

                            <div className="mt-4 flex justify-end">
                                <form
                                    action={testStorageProvider.bind(
                                        null,
                                        provider.id
                                    )}
                                >
                                    <Button
                                        type="submit"
                                        variant="outline"
                                        size="sm"
                                    >
                                        <RefreshCw className="mr-2 h-4 w-4" />

                                        Test connection
                                    </Button>
                                </form>
                            </div>
                        </div>
                    )
                )}
            </section>

            <section className="rounded-xl border bg-card p-4">
                <div className="flex gap-3">
                    <div className="rounded-lg border bg-muted/30 p-2">
                        <Plus className="h-5 w-5" />
                    </div>

                    <div>
                        <h2 className="font-semibold">
                            Add External Folder
                        </h2>

                        <p className="text-sm text-muted-foreground">
                            Add an HDD, SSD, or another filesystem location.
                        </p>
                    </div>
                </div>

                <form
                    action={createStorageProvider}
                    className="mt-4 space-y-4 border-t pt-4"
                >
                    <div className="grid gap-4 md:grid-cols-2">
                        <label className="space-y-1.5 text-sm">
                            <span className="font-medium">
                                Name
                            </span>

                            <input
                                name="name"
                                className={inputClass}
                                placeholder="Archive HDD"
                                required
                            />
                        </label>

                        <label className="space-y-1.5 text-sm">
                            <span className="font-medium">
                                Root folder
                            </span>

                            <input
                                name="rootPath"
                                className={inputClass}
                                placeholder={"E:\\CkayfolArchive"}
                                required
                            />
                        </label>

                        <label className="space-y-1.5 text-sm">
                            <span className="font-medium">
                                Role
                            </span>

                            <select
                                name="role"
                                defaultValue="archive"
                                className={inputClass}
                            >
                                <option value="archive">
                                    Archive
                                </option>

                                <option value="backup">
                                    Backup
                                </option>

                                <option value="mirror">
                                    Mirror
                                </option>

                                <option value="primary">
                                    Primary
                                </option>
                            </select>
                        </label>

                        <label className="space-y-1.5 text-sm">
                            <span className="font-medium">
                                Priority
                            </span>

                            <input
                                type="number"
                                name="priority"
                                defaultValue="100"
                                min="0"
                                max="10000"
                                step="1"
                                className={inputClass}
                                required
                            />
                        </label>
                    </div>

                    <label className="flex items-center gap-2 text-sm">
                        <input
                            type="checkbox"
                            name="detachable"
                            defaultChecked
                        />

                        Detachable / external drive
                    </label>

                    <div className="flex justify-end">
                        <Button type="submit">
                            <Plus className="mr-2 h-4 w-4" />

                            Add provider
                        </Button>
                    </div>
                </form>
            </section>
        </div>
    );
}