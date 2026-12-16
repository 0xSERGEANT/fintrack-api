import type pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { connect, truncateAll } from '../support/database.js';

/** SQLSTATE codes of the rules the database enforces. */
const CHECK_VIOLATION = '23514';
const UNIQUE_VIOLATION = '23505';
const FOREIGN_KEY_VIOLATION = '23503';
const NUMERIC_OUT_OF_RANGE = '22003';

const OCCURRED_AT = '2026-10-21T10:00:00Z';

describe('T2-AC-4 constraints of the database, outside the API', () => {
    let db: pg.Client;
    let user: string;
    let account: string;
    let other: string;
    let expense: string;

    /** Inserts a row and returns its ID. */
    async function insert(sql: string, values: unknown[]): Promise<string> {
        const result = await db.query<{ id: string }>(`${sql} RETURNING id`, values);
        const row = result.rows[0];
        if (row === undefined) {
            throw new Error('insert returned no row');
        }
        return row.id;
    }

    /** The SQLSTATE of the error a statement raises, or null when it succeeds. */
    async function sqlstate(sql: string, values: unknown[] = []): Promise<string | null> {
        try {
            await db.query(sql, values);
            return null;
        } catch (error) {
            return (error as { code?: string }).code ?? 'unknown';
        }
    }

    const account_ = (currency: string, userId = user): Promise<string> =>
        insert('INSERT INTO accounts (user_id, name, currency) VALUES ($1, $2, $3)', [
            userId,
            'Cash',
            currency,
        ]);

    beforeAll(async () => {
        db = await connect();
    });

    afterAll(async () => {
        await db.end();
    });

    beforeEach(async () => {
        await truncateAll(db);
        user = await insert('INSERT INTO users (email, password_hash) VALUES ($1, $2)', [
            'owner@example.com',
            'hash',
        ]);
        account = await account_('UAH');
        other = await account_('UAH');
        expense = await insert('INSERT INTO categories (user_id, name, kind) VALUES ($1, $2, $3)', [
            user,
            'Food',
            'expense',
        ]);
    });

    const addTransaction = (amountMinor: string, accountId = account) =>
        sqlstate(
            'INSERT INTO transactions (account_id, category_id, amount_minor, occurred_at) VALUES ($1, $2, $3, $4)',
            [accountId, expense, amountMinor, OCCURRED_AT],
        );

    const addTransfer = (amountMinor: string, from = account, to = other) =>
        sqlstate(
            'INSERT INTO transfers (from_account_id, to_account_id, amount_minor, occurred_at) VALUES ($1, $2, $3, $4)',
            [from, to, amountMinor, OCCURRED_AT],
        );

    const addBudget = (month: string, limitMinor = '1000', currency = 'UAH') =>
        sqlstate(
            'INSERT INTO budgets (category_id, month, currency, limit_minor) VALUES ($1, $2, $3, $4)',
            [expense, month, currency, limitMinor],
        );

    describe('amounts', () => {
        it.each(['0', '-1', '-9223372036854775808'])(
            'rejects a transaction of %s',
            async (amount) => {
                expect(await addTransaction(amount)).toBe(CHECK_VIOLATION);
            },
        );

        it.each(['0', '-1'])('rejects a transfer of %s', async (amount) => {
            expect(await addTransfer(amount)).toBe(CHECK_VIOLATION);
        });

        it.each(['0', '-1'])('rejects a budget limit of %s', async (limit) => {
            expect(await addBudget('2026-10', limit)).toBe(CHECK_VIOLATION);
        });

        it('accepts 1 and the largest BIGINT, exactly', async () => {
            expect(await addTransaction('1')).toBeNull();
            expect(await addTransaction('9223372036854775807')).toBeNull();
            const stored = await db.query<{ amount_minor: string }>(
                'SELECT max(amount_minor) AS amount_minor FROM transactions',
            );
            expect(stored.rows[0]?.amount_minor).toBe('9223372036854775807');
        });

        it('rejects an amount past the BIGINT range', async () => {
            expect(await addTransaction('9223372036854775808')).toBe(NUMERIC_OUT_OF_RANGE);
        });
    });

    describe('transfers', () => {
        it('rejects a transfer from an account to itself', async () => {
            expect(await addTransfer('100', account, account)).toBe(CHECK_VIOLATION);
        });

        it('accepts a transfer between two accounts', async () => {
            expect(await addTransfer('100')).toBeNull();
        });
    });

    describe('budgets', () => {
        it('rejects a second budget for the same category and month', async () => {
            expect(await addBudget('2026-10')).toBeNull();
            expect(await addBudget('2026-10', '2000')).toBe(UNIQUE_VIOLATION);
        });

        it('accepts the same category in another month', async () => {
            expect(await addBudget('2026-10')).toBeNull();
            expect(await addBudget('2026-11')).toBeNull();
        });

        it.each(['2026-1', '2026-13', '2026-00', '26-10', '2026-10-01', 'october'])(
            'rejects the month %s',
            async (month) => {
                expect(await addBudget(month)).toBe(CHECK_VIOLATION);
            },
        );

        it.each(['uah', 'UA', 'UAHX'])('rejects the currency %s', async (currency) => {
            // CHAR(3) refuses a fourth character itself; the CHECK catches the rest.
            expect(await addBudget('2026-10', '1', currency)).not.toBeNull();
        });
    });

    describe('categories and accounts', () => {
        it('rejects a category kind that is neither income nor expense', async () => {
            expect(
                await sqlstate('INSERT INTO categories (user_id, name, kind) VALUES ($1, $2, $3)', [
                    user,
                    'Odd',
                    'transfer',
                ]),
            ).toBe(CHECK_VIOLATION);
        });

        it.each(['uah', 'UA', '123'])('rejects the account currency %s', async (currency) => {
            const code = await sqlstate(
                'INSERT INTO accounts (user_id, name, currency) VALUES ($1, $2, $3)',
                [user, 'Bad', currency],
            );

            expect(code).not.toBeNull();
        });

        it('rejects a second user with the same email', async () => {
            expect(
                await sqlstate('INSERT INTO users (email, password_hash) VALUES ($1, $2)', [
                    'owner@example.com',
                    'other',
                ]),
            ).toBe(UNIQUE_VIOLATION);
        });
    });

    describe('references', () => {
        const unknown = '3fa85f64-5717-4562-b3fc-2c963f66afa6';

        it('rejects rows that point at nothing', async () => {
            expect(await addTransaction('1', unknown)).toBe(FOREIGN_KEY_VIOLATION);
            expect(await addTransfer('1', unknown, other)).toBe(FOREIGN_KEY_VIOLATION);
            await expect(account_('UAH', unknown)).rejects.toMatchObject({
                code: FOREIGN_KEY_VIOLATION,
            });
        });

        it('rejects deleting an account that has history', async () => {
            await addTransaction('1');

            expect(await sqlstate('DELETE FROM accounts WHERE id = $1', [account])).toBe(
                FOREIGN_KEY_VIOLATION,
            );
        });
    });

    describe('idempotency keys', () => {
        const store = (key: string) =>
            sqlstate(
                'INSERT INTO idempotency_keys (key, request_hash, status_code, response) VALUES ($1, $2, $3, $4)',
                [key, 'hash', 201, '{}'],
            );

        it('rejects a key that is stored already: the database stops the duplicate', async () => {
            expect(await store('k1')).toBeNull();
            expect(await store('k1')).toBe(UNIQUE_VIOLATION);
            expect(await store('k2')).toBeNull();
        });
    });
});
