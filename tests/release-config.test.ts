import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test, type TestContext } from "node:test";
import { pathToFileURL } from "node:url";
import nextConfig from "../next.config";

const root = path.resolve(__dirname, "..");
const pkg = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8"));

function workspace(t: TestContext) {
    const dir = mkdtempSync(path.join(tmpdir(), "ckayfol-release-test-"));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    return dir;
}

test("the standard app scripts bind to loopback by default", () => {
    assert.match(pkg.scripts.dev, /(?:--hostname|-H) 127\.0\.0\.1/);
    assert.match(pkg.scripts.start, /(?:--hostname|-H) 127\.0\.0\.1/);
});

test("the Next.js dev server preserves repository-authored agent instructions", () => {
    assert.equal(nextConfig.agentRules, false);
});

test("the package fixes a pnpm version that supports the native build settings", () => {
    assert.match(pkg.packageManager, /^pnpm@11\.\d+\.\d+$/);
    assert.match(pkg.engines.pnpm, /11\./);
    assert.match(readFileSync(path.join(root, "pnpm-workspace.yaml"), "utf8"), /^allowBuilds:\s+[\s\S]*better-sqlite3: true/m);
});

test("db:init honors the same production dotenv overrides as Next", (t) => {
    const cwd = workspace(t);
    writeFileSync(path.join(cwd, ".env"), "DATABASE_URL=./common.sqlite\nUPLOAD_DIR=./common-uploads\n");
    writeFileSync(path.join(cwd, ".env.production.local"), "DATABASE_URL=./production.sqlite\nUPLOAD_DIR=./production-uploads\n");
    const env: NodeJS.ProcessEnv = { ...process.env, NODE_ENV: "production" };
    delete env.DATABASE_URL;
    delete env.UPLOAD_DIR;
    const args = String(pkg.scripts["db:init"]).split(/\s+/).slice(1).map((arg) => {
        if (arg === "tsx") return pathToFileURL(require.resolve("tsx")).href;
        if (arg === "scripts/init-db.ts") return path.join(root, arg);
        return arg;
    });
    const result = spawnSync(process.execPath, args, { cwd, env, encoding: "utf8", timeout: 30_000 });
    assert.ifError(result.error);
    assert.equal(result.status, 0, result.stderr);
    assert.ok(existsSync(path.join(cwd, "production.sqlite")));
    assert.ok(existsSync(path.join(cwd, "production-uploads")));
    assert.ok(!existsSync(path.join(cwd, "common.sqlite")));
});

test("custom root-level provider folders and public export templates stay out of Git", (t) => {
    const cwd = workspace(t);
    const git = (...args: string[]) => spawnSync("git", args, { cwd, encoding: "utf8" });
    assert.equal(git("init", "--quiet").status, 0);
    writeFileSync(path.join(cwd, ".gitignore"), readFileSync(path.join(root, ".gitignore")));
    for (const file of ["local-provider/fixture.txt", "public/templates/synthetic.csv", ".env.local", ".legacy-migrations/private.sql"]) {
        assert.equal(git("check-ignore", "-q", file).status, 0, file);
    }
    for (const file of ["src/app/api/attachments/upload/route.ts", "src/db/migrations/0000_baseline.sql", ".env.example"]) {
        assert.equal(git("check-ignore", "-q", file).status, 1, file);
    }
});

test("obsolete database mutation scripts and unused upstream starter assets stay out of the release", () => {
    for (const file of [
        "scripts/repair-time-entries-duration.ts", "scripts/patch-db.ts", "scripts/patch-task-tree.ts",
        "scripts/add-attachment-source-column.ts", "scripts/patch-attachments-updated-at.ts",
        "scripts/migrate-attachment-storage-model.ts", "scripts/cleanup-inline-attachments.ts",
        "public/file.svg", "public/globe.svg", "public/next.svg", "public/vercel.svg", "public/window.svg", "src/app/favicon.ico",
    ]) {
        assert.ok(!existsSync(path.join(root, file)), file);
    }
});
