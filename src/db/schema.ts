import {
    index,
    integer,
    primaryKey,
    sqliteTable,
    text,
    type AnySQLiteColumn,
    uniqueIndex,
} from "drizzle-orm/sqlite-core";
import { DEFAULT_TASK_ASSIGNEE } from "../lib/task-assignee";

export const requirements = sqliteTable("requirements", {
    id: integer("id").primaryKey({ autoIncrement: true }),
    title: text("title").notNull(),
    descriptionMarkdown: text("description_markdown").default("").notNull(),
    status: text("status").default("active").notNull(),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
});

export const clients = sqliteTable("clients", {
    id: integer("id").primaryKey({ autoIncrement: true }),
    name: text("name").notNull(),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
});

export const projects = sqliteTable("projects", {
    id: integer("id").primaryKey({ autoIncrement: true }),
    name: text("name").notNull(),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
});

export const subprojects = sqliteTable("subprojects", {
    id: integer("id").primaryKey({ autoIncrement: true }),
    projectId: integer("project_id").references(() => projects.id, {
        onDelete: "set null",
    }),
    name: text("name").notNull(),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
});

export const tags = sqliteTable("tags", {
    id: integer("id").primaryKey({ autoIncrement: true }),
    name: text("name").notNull(),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
});

export const tasks = sqliteTable("tasks", {
    id: integer("id").primaryKey({ autoIncrement: true }),

    parentTaskId: integer("parent_task_id").references(
        (): AnySQLiteColumn => tasks.id,
        {
            onDelete: "cascade",
        }
    ),

    sortOrder: integer("sort_order").default(0).notNull(),

    requirementId: integer("requirement_id").references(
        () => requirements.id,
        {
            onDelete: "set null",
        }
    ),

    title: text("title").notNull(),

    descriptionMarkdown: text("description_markdown")
        .default("")
        .notNull(),

    descriptionContentJson: text("description_content_json")
        .default('{"type":"doc","content":[]}')
        .notNull(),

    status: text("status").default("todo").notNull(),
    priority: text("priority").default("normal").notNull(),

    clientId: integer("client_id").references(() => clients.id, {
        onDelete: "set null",
    }),

    projectId: integer("project_id").references(() => projects.id, {
        onDelete: "set null",
    }),

    subprojectId: integer("subproject_id").references(() => subprojects.id, {
        onDelete: "set null",
    }),

    assignedTo: text("assigned_to").default(DEFAULT_TASK_ASSIGNEE).notNull(),

    deadline: text("deadline"),

    etaHoursX100: integer("eta_hours_x100").default(0).notNull(),

    project: text("project").default("").notNull(),

    externalUrl: text("external_url"),
    externalId: text("external_id"),

    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
});

export const taskTags = sqliteTable(
    "task_tags",
    {
        taskId: integer("task_id")
            .notNull()
            .references(() => tasks.id, {
                onDelete: "cascade",
            }),

        tagId: integer("tag_id")
            .notNull()
            .references(() => tags.id, {
                onDelete: "cascade",
            }),
    },
    (table) => ({
        pk: primaryKey({
            columns: [table.taskId, table.tagId],
        }),
    })
);

export const timeEntries = sqliteTable("time_entries", {
    id: integer("id").primaryKey({ autoIncrement: true }),

    taskId: integer("task_id")
        .notNull()
        .references(() => tasks.id, {
            onDelete: "cascade",
        }),

    date: text("date").notNull(),

    durationHoursX100: integer("duration_hours_x100").notNull(),

    billable: integer("billable", {
        mode: "boolean",
    })
        .default(true)
        .notNull(),

    description: text("description").default("").notNull(),

    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
});

export const comments = sqliteTable("comments", {
    id: integer("id").primaryKey({ autoIncrement: true }),

    taskId: integer("task_id")
        .notNull()
        .references(() => tasks.id, {
            onDelete: "cascade",
        }),

    bodyMarkdown: text("body_markdown").notNull(),

    bodyContentJson: text("body_content_json")
        .default('{"type":"doc","content":[]}')
        .notNull(),

    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
});

/*
 * Logical attachment.
 *
 * filePath remains temporarily for backwards compatibility with the
 * existing upload/file-serving code. It is nullable because a logical
 * attachment may eventually have no local physical copy.
 *
 * Physical copies are represented by attachmentStorageObjects.
 */
export const attachments = sqliteTable("attachments", {
    id: integer("id").primaryKey({ autoIncrement: true }),

    taskId: integer("task_id")
        .notNull()
        .references(() => tasks.id, {
            onDelete: "cascade",
        }),

    fileName: text("file_name").notNull(),

    filePath: text("file_path"),

    mimeType: text("mime_type").notNull(),

    source: text("source").default("manual").notNull(),

    /*
     * Logical/original attachment size.
     *
     * Individual physical copies may have different sizes and store
     * their own sizeBytes in attachment_storage_objects.
     */
    sizeBytes: integer("size_bytes").notNull(),

    type: text("type").notNull(),

    description: text("description").default("").notNull(),

    /*
     * Current desired storage policy.
     *
     * Examples:
     * - local_original
     * - local_compressed
     * - local_original_with_external_backup
     * - local_compressed_with_external_original
     * - remote_only
     */
    storagePolicy: text("storage_policy")
        .default("local_original")
        .notNull(),

    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
});

/*
 * A storage provider represents a logical storage destination.
 *
 * Examples:
 * - built-in local uploads
 * - detachable HDD
 * - Google Drive
 * - S3
 * - Backblaze B2
 * - WebDAV
 * - SFTP
 *
 * providerKey is a stable identity independent from an OS path or
 * Windows drive letter.
 */
export const storageProviders = sqliteTable(
    "storage_providers",
    {
        id: integer("id").primaryKey({
            autoIncrement: true,
        }),

        providerKey: text("provider_key").notNull(),

        name: text("name").notNull(),

        providerType: text("provider_type").notNull(),

        role: text("role").default("backup").notNull(),

        enabled: integer("enabled", {
            mode: "boolean",
        })
            .default(true)
            .notNull(),

        priority: integer("priority").default(100).notNull(),

        configJson: text("config_json").default("{}").notNull(),

        /*
         * Reference to credentials stored elsewhere.
         * We intentionally do not store raw provider secrets here.
         */
        credentialsRef: text("credentials_ref"),

        createdAt: text("created_at").notNull(),
        updatedAt: text("updated_at").notNull(),
    },
    (table) => ({
        providerKeyUnique: uniqueIndex(
            "storage_providers_provider_key_uidx"
        ).on(table.providerKey),

        providerTypeIndex: index(
            "storage_providers_provider_type_idx"
        ).on(table.providerType),
    })
);

/*
 * One physical or remote copy of a logical attachment.
 *
 * objectPath is relative to the provider root whenever the provider
 * has a filesystem root. This is important for detachable disks:
 * changing E:\ to F:\ does not change every stored object.
 */
export const attachmentStorageObjects = sqliteTable(
    "attachment_storage_objects",
    {
        id: integer("id").primaryKey({
            autoIncrement: true,
        }),

        attachmentId: integer("attachment_id")
            .notNull()
            .references(() => attachments.id, {
                onDelete: "cascade",
            }),

        providerId: integer("provider_id")
            .notNull()
            .references(() => storageProviders.id, {
                onDelete: "restrict",
            }),

        /*
         * Examples:
         * - original
         * - compressed
         * - backup_copy
         * - preview
         * - thumbnail
         */
        objectRole: text("object_role").notNull(),

        /*
         * Examples:
         * - available
         * - missing
         * - uploading
         * - failed
         * - deleted
         * - stale
         */
        status: text("status").default("available").notNull(),

        /*
         * The copy currently preferred by the application for normal
         * Open/Preview operations.
         */
        active: integer("active", {
            mode: "boolean",
        })
            .default(false)
            .notNull(),

        /*
         * Provider-relative path where applicable.
         *
         * Example:
         * screenshots/2026/08/task-15-....png
         */
        objectPath: text("object_path"),

        /*
         * Stable opaque ID supplied by remote providers such as
         * Google Drive.
         */
        remoteObjectId: text("remote_object_id"),

        /*
         * Optional provider URL for opening the remote object.
         */
        remoteUrl: text("remote_url"),

        fileName: text("file_name").notNull(),
        mimeType: text("mime_type").notNull(),
        sizeBytes: integer("size_bytes").notNull(),

        checksumSha256: text("checksum_sha256"),

        errorMessage: text("error_message"),

        lastVerifiedAt: text("last_verified_at"),

        createdAt: text("created_at").notNull(),
        updatedAt: text("updated_at").notNull(),
    },
    (table) => ({
        attachmentIndex: index(
            "attachment_storage_objects_attachment_id_idx"
        ).on(table.attachmentId),

        providerIndex: index(
            "attachment_storage_objects_provider_id_idx"
        ).on(table.providerId),

        statusIndex: index(
            "attachment_storage_objects_status_idx"
        ).on(table.status),

        remoteObjectUnique: uniqueIndex(
            "attachment_storage_objects_remote_object_uidx"
        ).on(table.providerId, table.remoteObjectId),
    })
);

/*
 * Persistent representation of long-running storage operations.
 *
 * Actual worker/executor logic will be implemented separately.
 */
export const attachmentProcessingJobs = sqliteTable(
    "attachment_processing_jobs",
    {
        id: integer("id").primaryKey({
            autoIncrement: true,
        }),

        attachmentId: integer("attachment_id")
            .notNull()
            .references(() => attachments.id, {
                onDelete: "cascade",
            }),

        providerId: integer("provider_id").references(
            () => storageProviders.id,
            {
                onDelete: "set null",
            }
        ),

        storageObjectId: integer("storage_object_id").references(
            () => attachmentStorageObjects.id,
            {
                onDelete: "set null",
            }
        ),

        /*
         * Examples:
         * - archive_original
         * - compress_local
         * - archive_and_compress
         * - move_to_remote
         * - restore_local_original
         * - restore_local_compressed
         * - verify_storage
         */
        jobType: text("job_type").notNull(),

        /*
         * pending | running | success | failed | cancelled
         */
        status: text("status").default("pending").notNull(),

        /*
         * 0..10000 where 10000 = 100.00%
         */
        progressX100: integer("progress_x100").default(0).notNull(),

        inputJson: text("input_json").default("{}").notNull(),

        resultJson: text("result_json"),

        errorMessage: text("error_message"),

        attempts: integer("attempts").default(0).notNull(),

        maxAttempts: integer("max_attempts").default(3).notNull(),

        startedAt: text("started_at"),
        finishedAt: text("finished_at"),

        createdAt: text("created_at").notNull(),
        updatedAt: text("updated_at").notNull(),
    },
    (table) => ({
        attachmentIndex: index(
            "attachment_processing_jobs_attachment_id_idx"
        ).on(table.attachmentId),

        statusIndex: index(
            "attachment_processing_jobs_status_idx"
        ).on(table.status),
    })
);

export const settings = sqliteTable("settings", {
    key: text("key").primaryKey(),
    valueJson: text("value_json").notNull(),
    updatedAt: text("updated_at").notNull(),
});
