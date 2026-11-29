# Ckayfol Momentum

Ckayfol Momentum is a personal work ledger for tracking tasks, work notes, time, and supporting files on your own computer. See the [v0.1.0 release notes](docs/releases/v0.1.0.md).

![Task Details view showing task metadata, rich-text description, work notes, time entries, and child tasks](docs/screenshots/task-details.png)

## Access and security

**Ckayfol Momentum has no authentication or authorization.** Both app commands listen on `127.0.0.1` by default. Any local process that can reach the app can read and change its records and attachments. Use it on a trusted single-user computer. Keep the listener off shared networks, public interfaces, proxies, tunnels, and port forwards. Restrict filesystem access to the database, uploads, manifests, backups, and environment files, and keep them out of version control.

## Overview

- A dashboard for active and recent tasks and time logged today (UTC).
- Tasks and subtasks with status, priority, clients, projects, subprojects, tags, deadlines, and estimates.
- Rich-text task descriptions and comments, with inline file, image, and video attachments.
- Time entries per task, with durations and a billable flag.
- Local file upload, preview, download, and replacement.
- Storage settings for registering external folders and testing their connection and identity.

### Dashboard

The dashboard summarizes active tasks, recent work items, and total hours logged today (UTC).

![Dashboard showing active task counts, daily logged time, and recent tasks](docs/screenshots/dashboard.png)

### Tasks

The task index lists work items across statuses and priorities for quick navigation.

![Tasks list displaying work items with status and priority badges](docs/screenshots/tasks.png)

## Key features

### Child tasks

Break tasks into subtasks and follow each child item's status, priority, and logged hours from the parent task.

![Child tasks panel showing subtasks with status, priority, and logged hours](docs/screenshots/child-tasks.png)

### Attachments

Drop, paste, or select files on a task to preview, open, replace, or delete attachments while keeping rich-text references intact.

![Attachments panel showing file upload, image preview, and replacement controls](docs/screenshots/attachments.png)

## Install and run

You need Node.js 22.13 or newer in the 22.x line, or Node.js 24.x, and **pnpm 11.29.0**. The project pins this pnpm release and allows the native build script for SQLite. Use a local filesystem that supports hard links for the SQLite file. Run these commands from the repository root for a **fresh** installation.

The release was verified on Windows x64 with Node.js 22.13.0 and 24.18.0. Linux, macOS, and other architectures have no release verification for v0.1.0. Keep the SQLite database on a local filesystem.

```sh
npm install --global pnpm@11.29.0
pnpm install --frozen-lockfile
cp .env.example .env
pnpm db:init
pnpm dev
```

On Windows PowerShell, use `Copy-Item .env.example .env` for the copy step. Open `http://127.0.0.1:3000`. Initialize the database before building and starting the production server.

```sh
pnpm build
pnpm start
```

Task and dashboard pages read the database at request time. Use an empty or synthetic database and an isolated source copy when building artifacts to share.

`pnpm db:init` applies the public Drizzle migrations to a new SQLite file, creates the upload directory, and binds that directory to the built-in storage provider with a manifest. Use a fresh upload directory for each new database. The command publishes the prepared database only after these steps succeed. An existing database file or SQLite sidecar makes the command exit without opening it. Follow the [database upgrade guide](docs/database-upgrade.md) to upgrade an offline legacy backup and confirm its upload directory. An existing public-format database without a managed manifest needs only the directory confirmation step.

### Configuration

| Variable | Purpose | Default when unset |
| --- | --- | --- |
| `DATABASE_URL` | Path to the SQLite file | `./data/ckayfol-momentum.db` |
| `UPLOAD_DIR` | Root for the built-in local upload provider at initialization | `./data/uploads` |

The example environment file puts both paths under `./data/example/`. SQLite paths resolve from the repository root when using the supplied commands. The database tools use Next.js dotenv rules and default to production mode. Set `NODE_ENV=development` for a CLI command when using development-specific dotenv files. Values set in the shell take precedence. Use the same database for initialization, build and startup. Keep runtime roots under an ignored folder such as `data/` or outside the checkout. Public source folders must contain only reviewed release files.

## Architecture and storage

The Next.js App Router renders the UI and provides server actions for changes. Route handlers handle uploads and file delivery. Drizzle ORM and better-sqlite3 manage the local SQLite database. The application schema is in [`src/db/schema.ts`](src/db/schema.ts), with the public migration chain in [`src/db/migrations/`](src/db/migrations/). Tiptap handles rich-text content.

A logical attachment has a stable ID used by task descriptions and comments. Storage objects connect that ID to physical copies and their providers. New uploads use the built-in local provider. Each managed storage object stores a path relative to its provider root. The root is recorded when the provider is created, so changing `UPLOAD_DIR` later leaves existing files and provider configuration in place.

The app verifies each provider’s manifest before accessing its files. If the preferred copy is unavailable, it tries other verified copies. Deletion keeps the catalog while a provider is unavailable or an unlink fails. Reconnect the provider and retry from the attachment controls. Files shared by other attachments stay in place. Replacement keeps older copies and their job references until explicit deletion. Interrupted uploads that never reached the catalog are recovered on a later verified upload after one hour.

Back up SQLite, the upload directory and its manifest together, using a consistent snapshot. Keep all copies private. External folder registration records the folder identity without transferring files to it.

### Storage management

Use Settings to inspect the primary local upload provider, verify its manifest connection, and register external folders.

![Storage Settings showing the primary local upload provider and the form to register external folders](docs/screenshots/storage-settings.png)

## Demo and README screenshots

From an installed source copy, run `pnpm demo:seed --dir ./data/demo-v0.1.0` to create a fictional workspace in a new directory. The command refuses any existing target and uses only the paths inside its own directory. The [demo guide](docs/demo.md) has separate launch commands and the screenshot checklist.

## Roadmap

- Dedicated Requirements and cross-task Time views, and timesheet export.
- Verified backups to other providers, plus archive, compression, and restore workflows.
- Access controls and additional storage providers.

## Development

Run the database tests with `pnpm test:db`. They use temporary SQLite files and upload directories. Run `pnpm test:release` from an installed, clean source copy with no Git metadata or private dotenv files. It builds and starts a loopback-only app with synthetic data and checks the production artifacts and pages. To type-check without producing output files, run `pnpm exec tsc --noEmit --incremental false`. See [`AGENTS.md`](AGENTS.md) for development commands.

Ckayfol Momentum is available under the [MIT License](LICENSE). See the [third-party notices](THIRD_PARTY_NOTICES.md) for vendored UI code.
