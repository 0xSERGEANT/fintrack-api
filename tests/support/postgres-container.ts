import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { PostgreSqlContainer } from '@testcontainers/postgresql';

/** The image of docker-compose.yml, so tests and development run one PostgreSQL version. */
function composeImage(): string {
    const compose = readFileSync('docker-compose.yml', 'utf8');
    const image = /^\s*image:\s*(postgres:\S+)/m.exec(compose)?.[1];
    if (image === undefined) {
        throw new Error('docker-compose.yml names no postgres image');
    }
    return image;
}

/**
 * Vitest globalSetup of `make test-int` and `make e2e` (ADR 0011): one migrated PostgreSQL in a
 * container for the whole run. The test workers inherit its DATABASE_URL; the returned function
 * removes the container.
 */
export default async function setup(): Promise<() => Promise<void>> {
    const container = await new PostgreSqlContainer(composeImage()).start();
    process.env.DATABASE_URL = container.getConnectionUri();
    execSync('pnpm exec prisma migrate deploy', { env: process.env, stdio: 'pipe' });
    execSync('node scripts/db-indexes.mjs', { env: process.env, stdio: 'pipe' });
    return async () => {
        await container.stop();
    };
}
