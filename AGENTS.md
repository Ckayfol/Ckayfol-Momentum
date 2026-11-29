# Development instructions

- Use Node.js 22.13+ in the 22.x line or 24.x and pnpm. Run commands from the repository root.
- Use `pnpm test:db` for database regressions, `pnpm exec tsc --noEmit --incremental false` for type checking, and `pnpm build` for production verification.
- Set both `DATABASE_URL` and `UPLOAD_DIR` to disposable locations before running the app, initializing a database, or building. Use synthetic records. Access to existing databases, attachments, provider roots, and environment secrets requires explicit owner authorization.
- `src/db/schema.ts` is the Drizzle schema. Generate a new migration for schema changes after the baseline. Preserve previously applied SQL, snapshots and journal entries. Test the physical schema and foreign keys. Use `pnpm db:init` for an unused database path and follow the upgrade guide for legacy data.
- Keep Next.js route handlers and server actions responsible for server-side I/O. Preserve task assignees, attachment IDs, references in rich-text documents, and storage object/provider relationships.
- Keep provider keys stable and object paths relative to their provider roots. Verify that a provider is available before operating on its physical files. An offline external folder is different from a missing attachment.
- Keep runtime files, credentials, provider manifests, private handoffs and legacy migration archives out of Git. Keep the unauthenticated app on trusted loopback interfaces.
