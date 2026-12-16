import { type ChildProcess, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { type AddressInfo, createServer } from 'node:net';
import { setTimeout as sleep } from 'node:timers/promises';
import { afterAll, beforeAll, expect, it } from 'vitest';

/** Test values of the seeded user; no real credentials. */
const OWNER = { email: 'e2e@example.com', password: 'e2e-password-1' };
const START_TIMEOUT_MS = 30_000;
const STOP_TIMEOUT_MS = 5_000;

interface Money {
    amountMinor: string;
    currency: string;
}

/** The fields of a line of the application's log that the journey reads. */
interface LogLine {
    businessProcessId?: string;
    context?: string;
    msg: string;
    req?: { method: string; url: string };
    res?: { statusCode: number };
}

const uah = (amountMinor: string): Money => ({ amountMinor, currency: 'UAH' });

async function freePort(): Promise<number> {
    const server = createServer().listen(0, '127.0.0.1');
    await once(server, 'listening');
    const { port } = server.address() as AddressInfo;
    server.close();
    await once(server, 'close');
    return port;
}

/**
 * The build as it ships: `node dist/main.js` as a process in production mode, on the PostgreSQL
 * of the run. `make e2e` builds it with GIT_SHA, which /version must return.
 */
const sha = process.env.GIT_SHA;
let app: ChildProcess;
let base: string;
let output = '';
let token = '';

const running = (): boolean => app.exitCode === null && app.signalCode === null;

beforeAll(async () => {
    const port = await freePort();
    base = `http://127.0.0.1:${String(port)}`;
    app = spawn(process.execPath, ['dist/main.js'], {
        env: {
            ...process.env,
            NODE_ENV: 'production',
            LOG_LEVEL: 'info',
            HOST: '127.0.0.1',
            PORT: String(port),
            STORAGE: 'postgres',
            JWT_SECRET: 'e2e-jwt-secret-0123456789abcdef0123',
            JWT_TTL_SECONDS: '3600',
            SEED_EMAIL: OWNER.email,
            SEED_PASSWORD: OWNER.password,
        },
        stdio: ['ignore', 'pipe', 'pipe'],
    });
    for (const stream of [app.stdout, app.stderr]) {
        stream?.on('data', (chunk: Buffer) => {
            output += chunk.toString();
        });
    }

    const deadline = Date.now() + START_TIMEOUT_MS;
    while (running() && Date.now() < deadline) {
        const ready = await fetch(`${base}/health/ready`).catch(() => null);
        if (ready?.status === 200) {
            return;
        }
        await sleep(100);
    }
    throw new Error(`the application did not become ready:\n${output}`);
});

// Runs after a failed step or a failed start too, so no process is left behind.
afterAll(async () => {
    if (!running()) {
        return;
    }
    const exited = once(app, 'exit');
    app.kill('SIGTERM');
    const force = setTimeout(() => app.kill('SIGKILL'), STOP_TIMEOUT_MS);
    await exited;
    clearTimeout(force);
});

/** Sends a request, expects the status, and returns the body. */
async function call<T>(status: number, method: string, path: string, body?: object): Promise<T> {
    const reply = await fetch(`${base}${path}`, {
        method,
        headers: {
            ...(token === '' ? {} : { authorization: `Bearer ${token}` }),
            ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const text = await reply.text();
    expect(reply.status, `${method} ${path}: ${text}`).toBe(status);
    return JSON.parse(text) as T;
}

const created = async (path: string, body: object): Promise<string> =>
    (await call<{ id: string }>(201, 'POST', path, body)).id;

it('T3-AC-5 signs in, records money, sets a budget, and gets a statement that adds up', async () => {
    token = (await call<{ accessToken: string }>(200, 'POST', '/auth/login', OWNER)).accessToken;

    const card = await created('/accounts', { name: 'Card', currency: 'UAH' });
    const savings = await created('/accounts', { name: 'Savings', currency: 'UAH' });
    const salary = await created('/categories', { name: 'Salary', kind: 'income' });
    const food = await created('/categories', { name: 'Food', kind: 'expense' });

    await created('/transactions', {
        accountId: card,
        categoryId: salary,
        amountMinor: '100000',
        occurredAt: '2026-10-01T09:00:00Z',
    });
    await created('/transactions', {
        accountId: card,
        categoryId: food,
        amountMinor: '25000',
        occurredAt: '2026-10-05T09:00:00Z',
    });
    await created('/transfers', {
        fromAccountId: card,
        toAccountId: savings,
        amountMinor: '30000',
        occurredAt: '2026-10-10T09:00:00Z',
    });

    await call(200, 'PUT', '/budgets', {
        categoryId: food,
        month: '2026-10',
        limitMinor: '40000',
        currency: 'UAH',
    });
    const usage = await call<{ items: object[] }>(200, 'GET', '/budgets/2026-10');
    expect(usage.items).toEqual([
        {
            categoryId: food,
            month: '2026-10',
            limit: uah('40000'),
            spent: uah('25000'),
            remaining: uah('15000'),
        },
    ]);

    const statement = await call<{
        opening: Money;
        movements: { amount: Money }[];
        closing: Money;
    }>(
        200,
        'GET',
        `/statements?accountId=${card}&from=2026-10-01T00:00:00Z&to=2026-11-01T00:00:00Z`,
    );
    expect(statement.opening).toEqual(uah('0'));
    expect(statement.movements.map((movement) => movement.amount.amountMinor)).toEqual([
        '100000',
        '-25000',
        '-30000',
    ]);
    const sum = statement.movements.reduce(
        (total, movement) => total + BigInt(movement.amount.amountMinor),
        BigInt(statement.opening.amountMinor),
    );
    expect(statement.closing).toEqual(uah(String(sum)));

    // The statement and the account list agree on what the account holds.
    const accounts = await call<{ items: { id: string; balance: Money }[] }>(
        200,
        'GET',
        '/accounts',
    );
    expect(accounts.items.find((row) => row.id === card)?.balance).toEqual(statement.closing);

    expect(sha, 'run through `make e2e`, which sets GIT_SHA').toMatch(/^[0-9a-f]{40}$/);
    expect(await call(200, 'GET', '/version')).toEqual({ sha });
});

it('T2-AC-9 logs every database operation of a request, and its result, under one ID', async () => {
    const transfer = {
        fromAccountId: randomUUID(),
        toAccountId: randomUUID(),
        amountMinor: '1',
        occurredAt: '2026-10-11T09:00:00Z',
    };
    await call(404, 'POST', '/transfers', transfer);
    await call(200, 'GET', '/health/ready');

    const lines = output
        .split('\n')
        .filter((line) => line.startsWith('{'))
        .map((line) => JSON.parse(line) as LogLine);
    const posts = lines.filter(
        (line) => line.req?.method === 'POST' && line.req.url === '/transfers',
    );
    const operationsOf = (request: LogLine | undefined): unknown[] =>
        lines
            .filter(
                (line) =>
                    line.context === 'Database' &&
                    line.businessProcessId === request?.businessProcessId,
            )
            .map((line) => line.msg);

    expect(posts.map((line) => line.res?.statusCode)).toEqual([201, 404]);
    expect(operationsOf(posts[0])).toEqual([
        'Account.findFirst: ok',
        'Account.findFirst: ok',
        '$queryRaw account_balances: ok',
        '$queryRaw account_balances: ok',
        'Transfer.create: ok',
        'transaction: committed',
    ]);
    expect(operationsOf(posts[1])).toEqual([
        'Account.findFirst: ok',
        'transaction: rolled back (account_not_found)',
    ]);
    // No operation without an ID: not of the probe, and not of the start, which seeds the user.
    const operations = lines.filter((line) => line.context === 'Database');
    expect(operations.filter((line) => line.businessProcessId === undefined)).toEqual([]);
    expect(operations.map((line) => line.msg)).toContain('User.upsert: ok');
});
