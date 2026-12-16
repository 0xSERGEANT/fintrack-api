import { existsSync } from 'node:fs';
import pg from 'pg';

/** The database of the DB tests: DATABASE_URL, from the environment or the local .env. */
export function databaseUrl(): string {
    if (process.env.DATABASE_URL === undefined && existsSync('.env')) {
        process.loadEnvFile('.env');
    }
    const url = process.env.DATABASE_URL;
    if (url === undefined || url === '') {
        throw new Error(
            'DATABASE_URL is not set: run `make db-up db-migrate` and see .env.example',
        );
    }
    return url;
}

/** Every table of the schema, children first; one place to keep in step with the migrations. */
const TABLES = [
    'account_balances',
    'idempotency_keys',
    'budgets',
    'transfers',
    'transactions',
    'categories',
    'accounts',
    'users',
] as const;

/** A direct connection, which bypasses the API: the tests insert what the API would refuse. */
export async function connect(): Promise<pg.Client> {
    const client = new pg.Client({ connectionString: databaseUrl() });
    await client.connect();
    return client;
}

/** Empties every table, so a test starts from the state of a clean, migrated database. */
export async function truncateAll(client: pg.Client): Promise<void> {
    await client.query(`TRUNCATE ${TABLES.join(', ')} RESTART IDENTITY CASCADE`);
}

/** Empties the database of DATABASE_URL: a scenario run starts from a clean, migrated database. */
export async function resetDatabase(): Promise<void> {
    const client = await connect();
    try {
        await truncateAll(client);
    } finally {
        await client.end();
    }
}
