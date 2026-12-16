import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { loadConfig, UnavailableError } from '../../src/common/index.js';
import {
    MAX_ATTEMPTS,
    PostgresTransactionRunner,
} from '../../src/storage/postgres-transaction-runner.js';
import { PrismaService } from '../../src/storage/prisma.service.js';
import { SqlCounter } from '../../src/storage/sql-counter.js';
import { connect, databaseUrl, truncateAll } from '../support/database.js';

/**
 * Real serialization failures, made on purpose: two SERIALIZABLE transactions that each read what
 * the other writes. The use case reads `users` and writes `idempotency_keys`; a second connection
 * reads `idempotency_keys`, writes `users` and commits first, so PostgreSQL aborts the use case
 * at its commit with 40001.
 */
describe('T2-AC-4 retries of the transaction runner', () => {
    let prisma: PrismaService;
    let runner: PostgresTransactionRunner;
    let other: pg.Client;

    beforeAll(async () => {
        const config = loadConfig({ NODE_ENV: 'test', DATABASE_URL: databaseUrl() });
        prisma = new PrismaService(config, new SqlCounter());
        runner = new PostgresTransactionRunner(prisma);
        other = await connect();
    });

    beforeEach(async () => {
        await truncateAll(other);
    });

    afterAll(async () => {
        await prisma.onModuleDestroy();
        await other.end();
    });

    /** The rival: reads `idempotency_keys`, writes a user, commits; so it wins over the use case. */
    async function rivalCommitsFirst(): Promise<void> {
        const rival = await connect();
        try {
            await rival.query('BEGIN ISOLATION LEVEL SERIALIZABLE');
            await rival.query('SELECT count(*) FROM idempotency_keys');
            await rival.query('INSERT INTO users (id, email, password_hash) VALUES ($1, $2, $3)', [
                randomUUID(),
                `${randomUUID()}@example.com`,
                'hash',
            ]);
            await rival.query('COMMIT');
        } finally {
            await rival.end();
        }
    }

    /** One attempt of the use case; `conflicts` says whether the rival gets in between. */
    function useCase(key: string, conflicts: () => boolean, attempts: { count: number }) {
        return async (): Promise<string> => {
            attempts.count += 1;
            await prisma.db.$queryRaw`SELECT count(*) FROM users`;
            await prisma.db.idempotencyKey.create({
                data: { key, requestHash: 'hash', statusCode: 201, response: {} },
            });
            if (conflicts()) {
                await rivalCommitsFirst();
            }
            return 'done';
        };
    }

    const keysInDatabase = async (): Promise<number> => {
        const result = await other.query<{ count: string }>(
            'SELECT count(*) FROM idempotency_keys',
        );
        return Number(result.rows[0]?.count);
    };

    it('runs the whole use case again after a serialization failure, and commits it once', async () => {
        const attempts = { count: 0 };
        // The rival gets in on the first attempt only.
        const result = await runner.run(useCase('retried', () => attempts.count === 1, attempts));

        expect(result).toBe('done');
        expect(attempts.count).toBe(2);
        expect(await keysInDatabase()).toBe(1);
    });

    it('answers 503 with Retry-After once the attempts are used up, and leaves nothing behind', async () => {
        const attempts = { count: 0 };

        const failure = await runner
            .run(useCase('never-committed', () => true, attempts))
            .catch((error: unknown) => error);

        expect(attempts.count).toBe(MAX_ATTEMPTS);
        expect(failure).toBeInstanceOf(UnavailableError);
        expect(failure).toMatchObject({ code: 'write_conflict', retryAfterSeconds: 5 });
        expect(await keysInDatabase()).toBe(0);
    });

    it('does not retry a failure that is not a conflict', async () => {
        const attempts = { count: 0 };

        await expect(
            runner.run(async () => {
                attempts.count += 1;
                await prisma.db.$queryRaw`SELECT 1 / 0`;
            }),
        ).rejects.not.toBeInstanceOf(UnavailableError);

        expect(attempts.count).toBe(1);
    });
});
