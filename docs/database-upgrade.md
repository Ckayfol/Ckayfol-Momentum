# Upgrade a legacy database

`pnpm db:upgrade` validates an offline legacy SQLite backup and can build a separate database with the current public schema. `pnpm db:init` creates fresh databases. Application startup opens the configured file without applying either command or running migrations.

## Prepare an offline backup

Stop application writes and create a standalone, consistent SQLite backup with SQLite backup tooling. Keep the original database and its migration history private. A raw copy of a live database can omit committed WAL changes. Close the backup and verify that it has no SQLite WAL, SHM, or rollback journal sidecars.

The upgrader checks the backup file and copies it into a private temporary directory before opening its copy with SQLite. It rejects source sidecars and changes detected during the copy. It does not open the input file through SQLite, load an environment file, or consult `DATABASE_URL` or `UPLOAD_DIR` for either database path.

## Validate and create the upgraded file

Run these commands from the repository root. Supply private paths for the backup and the unused destination. The examples assume the legacy managed upload root was `./data/uploads`.

```sh
pnpm db:upgrade --source ./data/example-legacy.sqlite --dry-run --upload-root ./data/uploads
pnpm db:upgrade --source ./data/example-legacy.sqlite --output ./data/example-upgraded.sqlite --upload-root ./data/uploads
```

- `--dry-run` performs a full migration and copy into disposable SQLite files. It prints the observed journal state, discovered tables, source and target counts, and the number of derived rows. It publishes no output database.
- `--output` requires an unused path on a local filesystem that supports hard links. A validated, closed SQLite file is published atomically. Existing files and SQLite sidecars are protected from replacement.
- `--upload-root` is required when the backup has no built-in provider. When the provider already exists, omit the option or supply the same root. This is a lexical path mapping and does not create, open, or inspect the directory.
- `--legacy-cwd` sets the former application working directory for interpreting relative paths during mapping. When supplied, it stores formerly relative local provider roots as absolute paths. The tool preserves attachment path strings and provider-relative object paths. Without the option, relative roots still depend on the application's working directory. Use the original operating system's path conventions.
- `--legacy-migrations` optionally points to the installation's private Drizzle archive for exact migration checksum validation. Keep the archive out of Git. Without it, the report identifies a recognized legacy prefix by timestamps, checks journal structure, and validates the physical schema independently. It does not verify the legacy SQL hashes.

## Supported states and data handling

The utility recognizes the original core tables, known partial manual patches, and a fully patched physical schema without the public migration journal. A missing or empty journal can accompany a recognized physical schema. A valid legacy journal can lag the physical schema. An unfamiliar journal sequence, a journal ahead of the schema, an already public journal, unknown schema objects, unsupported constraints, broken references, or ambiguous conversions stop the upgrade.

The public baseline creates the destination schema and records the migrations it actually runs. Source journal entries remain in the backup. The upgrade preserves existing row IDs, timestamps, assignee values, task hierarchy, tags, comments, settings, and provider, object, and job relationships. It preserves existing auto-increment counters or advances them when derived rows require it. Current-format values are checked against the written rows.

- Minute durations convert to hundredths of an hour using the historical rounding rule. When both columns exist, their values must agree.
- A missing attachment update timestamp is derived from its creation timestamp. Existing timestamps are copied as stored. A missing task assignee uses the current neutral default. An existing assignee, including an empty string, is preserved.
- Existing rich-text content and its attachment IDs are preserved. Legacy text becomes editor content when the JSON column is missing or contains the exact empty document from the old migration and the legacy text is still present. Recognized legacy attachment tokens become attachment nodes. The original text remains in the legacy text field.
- When the project ID column is absent, a legacy project name can populate the project catalog or match a unique existing entry. Existing project IDs and null associations remain as stored when the column already exists.
- Existing provider and object rows are preserved, with the relative-root conversion described above when explicitly requested. An attachment with a legacy file path and no storage object gets a provider-relative mapping only if that path is lexically inside the built-in root. The new object is marked stale and unverified. File access requires verification of the provider, including for legacy paths. The upgrade command does not open provider directories or files.

Counts, projected values, foreign keys, task cycles, attachment references, and storage job consistency are checked before publication. Keep disk space for the source copy and staged target. An interrupted run can leave a `.ckayfol-db-upgrade-*` scratch directory. Once the process has stopped, remove only its abandoned scratch directories. Retry with an unused output path, or keep an existing published output for validation.

## Switch over

Review the dry-run and upgrade reports on an authorized backup before pointing the app at the new file. Once you have confirmed that the built-in upload directory is the correct one, point `DATABASE_URL` at the upgraded database and run the following from the repository root.

```sh
pnpm db:bind-upload-root --root /absolute/path/to/confirmed/uploads
```

The command requires the supplied directory to match the database configuration. It writes the managed identity manifest, or verifies an identity already registered in the database. Use the same command for a public-format database created before managed manifests were introduced. Keep the original database, roots and provider metadata available for rollback. Any writes made after switching need reconciliation before a rollback. Verify the installation's own data and integrations before switching it over.
