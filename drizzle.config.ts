import { defineConfig } from "drizzle-kit";
import { getDatabasePath } from "./src/db/config";
import { loadAppEnv } from "./scripts/load-app-env";

loadAppEnv();

export default defineConfig({
  schema: "./src/db/schema.ts",
  out: "./src/db/migrations",
  dialect: "sqlite",
  dbCredentials: {
    url: getDatabasePath(),
  },
});
