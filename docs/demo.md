# Ckayfol Momentum demo and screenshots

The demo contains three fictional clients and projects, nine tasks including four subtasks, six tags, six comments, and ten time entries. The featured task is **Finish the Emberfen visitor guide**. Each workspace has its own SQLite file, upload directory, and storage identity.

## Create a workspace

Use an installed, clean source copy with no private dotenv files. Run this from its root with an unused directory on a local filesystem that supports hard links.

```sh
pnpm demo:seed --dir ./data/demo-v0.1.0
```

The command claims a new directory before creating the database. It refuses any existing directory, file, or directory alias at the target path. It uses `demo.sqlite` and `uploads/` inside the new directory without consulting `DATABASE_URL`, `UPLOAD_DIR`, or dotenv files. Use a new directory to repeat a seed. To reproduce the same records and dates, supply the UTC date printed by the original run.

```sh
pnpm demo:seed --dir ./data/demo-repeat --date 2026-05-20
```

For screenshots, use the default date on the day of capture. The dashboard uses the current UTC date for **Today logged**, so an older fixed seed date can show zero there. With a fresh demo it shows **6.25h**.

## Start the demo on loopback

Keep the paths in the same terminal for both build and startup.

```powershell
$env:DATABASE_URL = (Resolve-Path -LiteralPath './data/demo-v0.1.0/demo.sqlite').Path
$env:UPLOAD_DIR = (Resolve-Path -LiteralPath './data/demo-v0.1.0/uploads').Path
pnpm build
pnpm start --port 3101
```

On a POSIX shell, use the same paths relative to the clean source root.

```sh
export DATABASE_URL="$PWD/data/demo-v0.1.0/demo.sqlite"
export UPLOAD_DIR="$PWD/data/demo-v0.1.0/uploads"
pnpm build
pnpm start --port 3101
```

## Capture checklist

Use a desktop viewport around 1440 × 960 at 100% zoom and capture the page area only. Check that the featured task and fictional client names are visible before capturing.

| Suggested image | Page | What to show |
| --- | --- | --- |
| `task-details.png` | `http://127.0.0.1:3101/tasks/1` | Visitor guide description, project details, work notes, and logged time |
| `dashboard.png` | `http://127.0.0.1:3101/dashboard` | Active tasks, the daily time total, and recent work |
| `tasks.png` | `http://127.0.0.1:3101/tasks` | The mix of task statuses and priorities |
| `child-tasks.png` | `http://127.0.0.1:3101/tasks/1` | Child tasks panel with subtasks and logged hours |
| `attachments.png` | `http://127.0.0.1:3101/tasks/1` | Attachments panel with upload, preview, and management controls |
| `storage-settings.png` | `http://127.0.0.1:3101/settings` | Primary provider and external folder form, captured only from an isolated non-personal demo path |

Never capture Settings from a personal directory because it displays absolute storage paths. Review the pixels and file metadata before adding images to `docs/screenshots/`. Commit only reviewed image files when the release is authorized. Keep the demo directory and its SQLite file out of Git.
