import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadConfig, UnavailableError } from '../../src/common/index.js';
import { mapStorageError } from '../../src/storage/postgres-errors.js';
import { PostgresTransactionRunner } from '../../src/storage/postgres-transaction-runner.js';
import { PrismaService } from '../../src/storage/prisma.service.js';
import { SqlCounter } from '../../src/storage/sql-counter.js';
import { type Api, expectProblem, startApp } from '../scenarios/helpers.js';
import { databaseUrl } from '../support/database.js';
import { DatabaseProxy } from '../support/proxy.js';

/** The answer must come within this, the longest a client waits for a 503 (docs/#2/spec.md). */
const WITHIN_MS = 3000;

const databaseAddress = (): URL => new URL(databaseUrl());

/** The URL of the same database, reached through `port` on this machine. */
function urlVia(port: number): string {
    const url = databaseAddress();
    url.hostname = '127.0.0.1';
    url.port = String(port);
    return url.toString();
}

describe('T2-AC-6 the database fails', () => {
    describe('over HTTP, while the database is switched off and on', () => {
        let proxy: DatabaseProxy;
        let api: Api;

        beforeAll(async () => {
            const address = databaseAddress();
            proxy = new DatabaseProxy({
                host: address.hostname,
                port: Number(address.port || 5432),
            });
            await proxy.start();
            api = await startApp({ STORAGE: 'postgres', DATABASE_URL: urlVia(proxy.port) });
        });

        afterAll(async () => {
            await api.close();
            await proxy.stop();
        });

        it('answers 503 with Retry-After while it is down, and succeeds again when it is back', async () => {
            expect((await api.get('/accounts')).statusCode).toBe(200);
            expect((await api.get('/health/ready')).statusCode).toBe(200);

            await proxy.stop();
            const started = Date.now();
            const reads = await Promise.all([
                api.get('/accounts'),
                api.post('/accounts', { name: 'Offline', currency: 'UAH' }),
            ]);

            expect(Date.now() - started).toBeLessThan(WITHIN_MS);
            for (const reply of reads) {
                expectProblem(reply, 503, 'database_unavailable');
                expect(reply.headers['retry-after']).toBe('5');
                // Nothing of the connection or the query reaches the client.
                expect(reply.body).not.toMatch(/127\.0\.0\.1|postgres|password|prisma/i);
            }
            // Liveness does not ask the database; readiness does.
            expect((await api.get('/health')).statusCode).toBe(200);
            expect((await api.get('/health/ready')).statusCode).toBe(503);

            await proxy.start();
            expect((await api.get('/accounts')).statusCode).toBe(200);
            expect((await api.get('/health/ready')).statusCode).toBe(200);
            expect(
                (await api.post('/accounts', { name: 'Back', currency: 'UAH' })).statusCode,
            ).toBe(201);
        });
    });

    it('answers every parallel write on one account in time when the database is silent', async () => {
        const url = databaseAddress();
        url.hostname = '10.255.255.1';
        const prisma = new PrismaService(
            loadConfig({ NODE_ENV: 'test', DATABASE_URL: url.toString() }),
            new SqlCounter(),
        );
        const runner = new PostgresTransactionRunner(prisma);
        const started = Date.now();

        const failures = await Promise.all(
            Array.from({ length: 5 }, () =>
                runner
                    .run(() => prisma.db.$queryRaw`SELECT 1`, ['card'])
                    .catch((error: unknown) => error),
            ),
        );
        await prisma.onModuleDestroy();

        expect(failures.every((failure) => failure instanceof UnavailableError)).toBe(true);
        expect(Date.now() - started).toBeLessThan(WITHIN_MS);
    });

    describe('on the storage itself, as the real errors come', () => {
        const prismaFor = (url: string, env: Record<string, string> = {}): PrismaService =>
            new PrismaService(
                loadConfig({ NODE_ENV: 'test', DATABASE_URL: url, ...env }),
                new SqlCounter(),
            );

        async function failureOf(
            prisma: PrismaService,
            work: () => Promise<unknown>,
        ): Promise<unknown> {
            const runner = new PostgresTransactionRunner(prisma);
            try {
                return await runner.run(work).catch((error: unknown) => error);
            } finally {
                await prisma.onModuleDestroy();
            }
        }

        it('maps a database that refuses connections to 503', async () => {
            const prisma = prismaFor(urlVia(1));

            const failure = await failureOf(prisma, () => prisma.db.$queryRaw`SELECT 1`);

            expect(failure).toBeInstanceOf(UnavailableError);
            expect(failure).toMatchObject({ code: 'database_unavailable', retryAfterSeconds: 5 });
        });

        it('maps a database that does not answer within the connect timeout to 503, in time', async () => {
            const url = databaseAddress();
            url.hostname = '10.255.255.1';
            const prisma = prismaFor(url.toString());
            const started = Date.now();

            const failure = await failureOf(prisma, () => prisma.db.$queryRaw`SELECT 1`);

            expect(failure).toBeInstanceOf(UnavailableError);
            expect(Date.now() - started).toBeLessThan(WITHIN_MS);
        });

        it('maps a statement that runs past its timeout to 503', async () => {
            const prisma = prismaFor(databaseUrl(), { DB_STATEMENT_TIMEOUT_MS: '100' });

            const failure = await failureOf(prisma, () => prisma.db.$queryRaw`SELECT pg_sleep(2)`);

            expect(failure).toBeInstanceOf(UnavailableError);
        });

        it('turns any other failure of the database into an error without its SQL', async () => {
            const prisma = prismaFor(databaseUrl());

            const failure = await failureOf(prisma, () => prisma.db.$queryRaw`SELECT 1 / 0`);

            expect(failure).toBeInstanceOf(Error);
            expect(failure).not.toBeInstanceOf(UnavailableError);
            expect((failure as Error).message).not.toMatch(/SELECT|prisma/i);
        });

        it('leaves a domain error and a bug as they are', () => {
            const bug = new TypeError('a bug');

            expect(mapStorageError(bug)).toBe(bug);
        });
    });
});
