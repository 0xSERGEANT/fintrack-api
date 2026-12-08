import { randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SQL_COUNT_HEADER } from '../../src/storage/sql-counter.js';
import { type Api, type Reply, openAccount, openCategory, startApp } from '../scenarios/helpers.js';
import { databaseUrl } from '../support/database.js';

/** The rows of the "many" side of the comparison; the spec says 1 and 50. */
const MANY = 50;
/** Filling those rows takes about 300 requests, near Vitest's 5 s default; speed is not tested here. */
const FILL_MS = 30_000;
const FROM = '2026-10-01T00:00:00Z';
const TO = '2026-11-01T00:00:00Z';

/** A distinct moment of October 2026 for the n-th row, so rows differ and keep an order. */
const at = (n: number): string =>
    `2026-10-${String(1 + Math.floor(n / 24)).padStart(2, '0')}T${String(n % 24).padStart(2, '0')}:00:00Z`;

/** SQL statements per request of the table "Data, queries and failures" in docs/#2/spec.md. */
const BUDGET: Record<string, number> = {
    'list accounts': 1,
    'list categories': 1,
    'list transactions': 1,
    'list transfers': 1,
    'budgets of a month': 1,
    statement: 3,
    'create account': 1,
    'create category': 1,
    'archive account': 3,
    // key, the parents (S6: account, category; S7: two accounts), a balance read for each
    // account that takes money (S6: 1, S7: 2), insert, key.
    'create transaction': 6,
    'create transfer': 7,
    'set budget': 2,
};

/** The SQL statements the application sent for the request, as it reports them outside production. */
function sqlOf(reply: Reply): number {
    expect(reply.statusCode).toBeLessThan(300);
    const header = reply.headers[SQL_COUNT_HEADER];
    expect(header).toBeTypeOf('string');
    return Number(header);
}

describe('T2-AC-3 no N+1: SQL per request does not grow with the rows', () => {
    let api: Api;
    let account: string;
    let other: string;
    let income: string;
    let expense: string;

    beforeAll(async () => {
        api = await startApp({ STORAGE: 'postgres', DATABASE_URL: databaseUrl() });
        account = await openAccount(api);
        other = await openAccount(api);
        income = await openCategory(api, 'income');
        expense = await openCategory(api, 'expense');
    });

    afterAll(async () => {
        await api.close();
    });

    /** Writes carry an Idempotency-Key, so their cost includes storing the response (ADR 0010). */
    const newKey = (): { headers: Record<string, string> } => ({
        headers: { 'idempotency-key': randomUUID() },
    });

    const spend = (n: number, options = newKey()): Promise<Reply> =>
        api.post(
            '/transactions',
            { accountId: account, categoryId: income, amountMinor: '100', occurredAt: at(n) },
            options,
        );

    const move = (n: number): Promise<Reply> =>
        api.post(
            '/transfers',
            { fromAccountId: account, toAccountId: other, amountMinor: '1', occurredAt: at(n) },
            newKey(),
        );

    const limit = (categoryId: string): Promise<Reply> =>
        api.put('/budgets', { categoryId, month: '2026-10', limitMinor: '1000', currency: 'UAH' });

    /** The SQL count of every request of the budget table, on the data as it is now. */
    async function measure(): Promise<Record<string, number>> {
        const counts: Record<string, number> = {};
        const count = async (name: string, request: Promise<Reply>): Promise<void> => {
            counts[name] = sqlOf(await request);
        };
        await count('list accounts', api.get('/accounts?limit=100'));
        await count('list categories', api.get('/categories?limit=100'));
        await count('list transactions', api.get(`/transactions?accountId=${account}&limit=100`));
        await count('list transfers', api.get('/transfers?limit=100'));
        await count('budgets of a month', api.get('/budgets/2026-10?limit=100'));
        await count('statement', api.get(`/statements?accountId=${account}&from=${FROM}&to=${TO}`));
        const created = api.post('/accounts', { name: 'Measured', currency: 'UAH' });
        await count('create account', created);
        await count(
            'create category',
            api.post('/categories', { name: 'Measured', kind: 'expense' }),
        );
        const id = (await created).json<{ id: string }>().id;
        await count('archive account', api.post(`/accounts/${id}/archive`));
        await count('create transaction', spend(0));
        await count('create transfer', move(0));
        await count('set budget', limit(expense));
        return counts;
    }

    it(
        'costs the same for 1 and for 50 rows, within the budget of the spec',
        { timeout: FILL_MS },
        async () => {
            // One row of everything: a transaction, a transfer, a budget, a category, an account.
            expect((await spend(1)).statusCode).toBe(201);
            expect((await move(1)).statusCode).toBe(201);
            expect((await limit(expense)).statusCode).toBe(200);
            const few = await measure();

            // Fifty rows of everything (the measuring above already added some).
            for (let n = 2; n < MANY + 2; n += 1) {
                expect((await spend(n)).statusCode).toBe(201);
                expect((await move(n)).statusCode).toBe(201);
                const category = await openCategory(api, 'expense');
                expect((await limit(category)).statusCode).toBe(200);
                await openAccount(api);
            }
            const many = await measure();

            // For `make report`: what was counted, next to its budget.
            mkdirSync('reports', { recursive: true });
            writeFileSync(
                'reports/sql-count.json',
                JSON.stringify(
                    Object.entries(many).map(([request, statements]) => ({
                        request,
                        few: few[request],
                        many: statements,
                        budget: BUDGET[request],
                        ok: statements === few[request] && statements <= (BUDGET[request] ?? 0),
                    })),
                    null,
                    2,
                ),
            );

            expect(many).toEqual(few);
            const over = Object.entries(many).filter(([name, n]) => n > (BUDGET[name] ?? 0));
            expect(over, 'requests over the budget of the spec: [name, statements]').toEqual([]);
        },
    );
});
