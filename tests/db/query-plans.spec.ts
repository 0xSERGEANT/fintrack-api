import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SqlCounter, type Statement } from '../../src/storage/sql-counter.js';
import {
    type Api,
    type PageBody,
    openAccount,
    openCategory,
    startApp,
} from '../scenarios/helpers.js';
import { connect, databaseUrl } from '../support/database.js';

/** The rows of the history the plans are read at (docs/#2/spec.md, T2-AC-3-rev2). */
const ROWS = 10_000;
const MONTH = '2026-10';
const FROM = '2026-10-01T00:00:00Z';
const TO = '2026-11-01T00:00:00Z';

interface PlanNode {
    'Node Type': string;
    'Relation Name'?: string;
    Plans?: PlanNode[];
}

/** Every Seq Scan over the movements in a plan, a subplan of a row included. */
function scansOfMovements(node: PlanNode): string[] {
    const own =
        node['Node Type'] === 'Seq Scan' &&
        (node['Relation Name'] === 'transactions' || node['Relation Name'] === 'transfers')
            ? [`Seq Scan on ${node['Relation Name']}`]
            : [];
    return [...own, ...(node.Plans ?? []).flatMap(scansOfMovements)];
}

describe('T2-AC-3 the plan of every list and aggregate reads an index, at 10,000 rows', () => {
    let api: Api;
    let db: pg.Client;
    let counter: SqlCounter;
    let account: string;

    beforeAll(async () => {
        api = await startApp({ STORAGE: 'postgres', DATABASE_URL: databaseUrl() });
        counter = api.app.get(SqlCounter, { strict: false });
        db = await connect();
        account = await openAccount(api);
        // The history is spread over 100 accounts, as a user's is: an account with half of all
        // rows would rightly be read by a Seq Scan.
        const owner = (await db.query<{ user_id: string }>('SELECT user_id FROM accounts')).rows[0];
        await db.query(
            `INSERT INTO accounts (user_id, name, currency)
             SELECT $1::uuid, 'Account ' || n, 'UAH' FROM generate_series(1, 99) n`,
            [owner?.user_id],
        );
        const accounts = (
            await db.query<{ id: string }>('SELECT id FROM accounts ORDER BY id')
        ).rows.map((row) => row.id);
        const income = await openCategory(api, 'income');
        const expenses: string[] = [];
        for (let n = 0; n < 20; n += 1) {
            const category = await openCategory(api, 'expense');
            expenses.push(category);
            await api.put('/budgets', {
                categoryId: category,
                month: MONTH,
                limitMinor: '100000',
                currency: 'UAH',
            });
        }
        // The history is inserted outside the API: 10,000 requests would be the slow part.
        await db.query(
            `INSERT INTO transactions (account_id, category_id, amount_minor, occurred_at)
             SELECT ($1::uuid[])[1 + n % 100], ($2::uuid[])[1 + n % 21], 1 + n % 500,
                    timestamptz '2026-01-01' + n * interval '47 minutes'
             FROM generate_series(1, $3::int) n`,
            [accounts, [income, ...expenses], ROWS],
        );
        await db.query(
            `INSERT INTO transfers (from_account_id, to_account_id, amount_minor, occurred_at)
             SELECT ($1::uuid[])[1 + n % 100], ($1::uuid[])[1 + (n + 1) % 100], 1 + n % 500,
                    timestamptz '2026-01-01' + n * interval '53 minutes'
             FROM generate_series(1, $2::int) n`,
            [accounts, ROWS],
        );
        await db.query('ANALYZE transactions, transfers, accounts, categories, budgets');
    });

    afterAll(async () => {
        await db.end();
        await api.close();
    });

    /** The statements that a request sends, read from the client as it sends them. */
    async function statementsOf(url: string): Promise<Statement[]> {
        const sent: Statement[] = [];
        const stop = counter.watch((statement) => sent.push(statement));
        const reply = await api.get(url);
        stop();
        expect(reply.statusCode).toBe(200);
        return sent.filter((statement) => /^\s*(select|with)\b/i.test(statement.sql));
    }

    async function scans(statement: Statement): Promise<string[]> {
        const result = await db.query<{ 'QUERY PLAN': { Plan: PlanNode }[] }>(
            `EXPLAIN (FORMAT JSON) ${statement.sql}`,
            statement.params,
        );
        const plan = result.rows[0]?.['QUERY PLAN'][0]?.Plan;
        return plan === undefined ? ['no plan'] : scansOfMovements(plan);
    }

    const pageOf = async (url: string): Promise<PageBody<unknown>> =>
        (await api.get(url)).json<PageBody<unknown>>();

    it.each([
        ['list accounts', () => '/accounts?limit=50'],
        ['list categories', () => '/categories?limit=50'],
        ['list transactions of all accounts', () => '/transactions?limit=50'],
        ['list transactions of an account', () => `/transactions?accountId=${account}&limit=50`],
        ['list transfers', () => '/transfers?limit=50'],
        ['budgets of a month', () => `/budgets/${MONTH}?limit=50`],
        ['statement', () => `/statements?accountId=${account}&from=${FROM}&to=${TO}`],
    ])('%s has no Seq Scan over transactions or transfers', async (_name, url) => {
        const statements = await statementsOf(url());

        expect(statements.length).toBeGreaterThan(0);
        for (const statement of statements) {
            expect(await scans(statement), statement.sql.slice(0, 80)).toEqual([]);
        }
    });

    it('a deep page of the transactions, by keyset, reads an index as well', async () => {
        const first = await pageOf('/transactions?limit=50');
        const statements = await statementsOf(
            `/transactions?limit=50&cursor=${first.nextCursor ?? ''}`,
        );

        expect(statements.length).toBeGreaterThan(0);
        for (const statement of statements) {
            expect(await scans(statement)).toEqual([]);
        }
    });
});
