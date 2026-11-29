export function getDatabasePath(): string {
    return process.env.DATABASE_URL || "./data/ckayfol-momentum.db";
}
