import { randomUUID } from 'node:crypto';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.factory.js';
import { loadConfig, type ProblemDetails } from '../../src/common/index.js';
import { JWT_SECRET, OWNER } from '../scenarios/helpers.js';
import { databaseUrl } from '../support/database.js';

/**
 * The application as a server: it listens on a free port and is called with `fetch`, so the
 * requests cross a real socket and the data a real database. No Fastify inject.
 */
describe('T3-AC-4 the HTTP server on PostgreSQL', () => {
    let app: NestFastifyApplication;
    let base: string;
    let token: string;
    let account: string;
    let other: string;
    let income: string;

    const call = (
        method: string,
        path: string,
        body?: object,
        headers: Record<string, string> = {},
    ): Promise<Response> =>
        fetch(`${base}${path}`, {
            method,
            headers: {
                ...(token === '' ? {} : { authorization: `Bearer ${token}` }),
                ...(body === undefined ? {} : { 'content-type': 'application/json' }),
                ...headers,
            },
            ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        });

    async function created(path: string, body: object): Promise<string> {
        const reply = await call('POST', path, body);
        expect(reply.status).toBe(201);
        return ((await reply.json()) as { id: string }).id;
    }

    async function expectProblem(reply: Response, status: number, code: string): Promise<void> {
        expect(reply.status).toBe(status);
        expect(reply.headers.get('content-type')).toMatch(/^application\/problem\+json/);
        const problem = (await reply.json()) as ProblemDetails;
        expect(problem).toMatchObject({ status, type: `urn:fintrack:problem:${code}` });
    }

    beforeAll(async () => {
        app = await createApp(
            loadConfig({
                NODE_ENV: 'test',
                LOG_LEVEL: 'silent',
                JWT_SECRET,
                SEED_EMAIL: OWNER.email,
                SEED_PASSWORD: OWNER.password,
                STORAGE: 'postgres',
                DATABASE_URL: databaseUrl(),
            }),
        );
        // Port 0: the system picks a free one.
        await app.listen(0, '127.0.0.1');
        base = await app.getUrl();
        token = '';
        const login = await call('POST', '/auth/login', OWNER);
        token = ((await login.json()) as { accessToken: string }).accessToken;
        account = await created('/accounts', { name: 'Card', currency: 'UAH' });
        other = await created('/accounts', { name: 'Cash', currency: 'UAH' });
        income = await created('/categories', { name: 'Salary', kind: 'income' });
    });

    afterAll(async () => {
        await app.close();
    });

    const balances = async (): Promise<Map<string, string>> => {
        const reply = await call('GET', '/accounts');
        const page = (await reply.json()) as {
            items: { id: string; balance: { amountMinor: string } }[];
        };
        return new Map(page.items.map((row) => [row.id, row.balance.amountMinor]));
    };

    it('is ready: the server reaches its database', async () => {
        const reply = await call('GET', '/health/ready');

        expect(reply.status).toBe(200);
        expect(reply.headers.get('x-content-type-options')).toBe('nosniff');
    });

    it('writes a repeated POST with one Idempotency-Key once, and answers it the same', async () => {
        const body = {
            accountId: account,
            categoryId: income,
            amountMinor: '1000',
            occurredAt: '2026-10-01T10:00:00Z',
        };
        const key = { 'idempotency-key': randomUUID() };

        const first = await call('POST', '/transactions', body, key);
        const second = await call('POST', '/transactions', body, key);

        expect([first.status, second.status]).toEqual([201, 201]);
        expect(await second.json()).toEqual(await first.json());
        expect((await balances()).get(account)).toBe('1000');
    });

    it('moves money between accounts in the database', async () => {
        await created('/transfers', {
            fromAccountId: account,
            toAccountId: other,
            amountMinor: '400',
            occurredAt: '2026-10-02T10:00:00Z',
        });

        const after = await balances();
        expect([after.get(account), after.get(other)]).toEqual(['600', '400']);
    });

    it('answers errors as problem+json over the socket', async () => {
        const unknown = {
            fromAccountId: account,
            toAccountId: randomUUID(),
            amountMinor: '1',
            occurredAt: '2026-10-02T10:00:00Z',
        };
        await expectProblem(await call('POST', '/transfers', unknown), 404, 'account_not_found');
        await expectProblem(await call('POST', '/accounts', {}), 400, 'validation_failed');

        const anonymous = await fetch(`${base}/accounts`);
        expect(anonymous.status).toBe(401);
        expect(anonymous.headers.get('content-type')).toMatch(/^application\/problem\+json/);
    });
});
