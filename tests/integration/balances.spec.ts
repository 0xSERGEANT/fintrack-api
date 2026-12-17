import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, truncateAll } from '../support/database.js';

const AT = '2026-10-21T10:00:00Z';

describe('T5-AC-7 a stored balance equals its movements (ADR 0016)', () => {
    let db: pg.Client;
    const cash = randomUUID();
    const card = randomUUID();
    const salary = randomUUID();
    const food = randomUUID();

    beforeAll(async () => {
        db = await connect();
        await truncateAll(db);
        const user = randomUUID();
        await db.query('INSERT INTO users (id, email, password_hash) VALUES ($1, $2, $3)', [
            user,
            'owner@example.com',
            'hash',
        ]);
        await db.query(
            `INSERT INTO accounts (id, user_id, name, currency)
             VALUES ($1, $3, 'Cash', 'UAH'), ($2, $3, 'Card', 'UAH')`,
            [cash, card, user],
        );
        await db.query(
            `INSERT INTO categories (id, user_id, name, kind)
             VALUES ($1, $3, 'Salary', 'income'), ($2, $3, 'Food', 'expense')`,
            [salary, food, user],
        );
    });

    afterAll(async () => {
        await db.end();
    });

    /** The stored balances of cash and card, checked against the sum over the movements. */
    async function balances(): Promise<[string, string]> {
        const result = await db.query<{ id: string; stored: string; summed: string }>(
            `SELECT a.id,
                    COALESCE(b.balance_minor, 0)::text AS stored,
                    (COALESCE((SELECT SUM(CASE c.kind WHEN 'income' THEN t.amount_minor
                                                      ELSE -t.amount_minor END)
                               FROM transactions t JOIN categories c ON c.id = t.category_id
                               WHERE t.account_id = a.id), 0)
                     + COALESCE((SELECT SUM(amount_minor) FROM transfers WHERE to_account_id = a.id), 0)
                     - COALESCE((SELECT SUM(amount_minor) FROM transfers WHERE from_account_id = a.id), 0)
                    )::text AS summed
             FROM accounts a LEFT JOIN account_balances b ON b.account_id = a.id`,
        );
        const of = (id: string): string => {
            const row = result.rows.find((candidate) => candidate.id === id);
            expect(row?.stored).toBe(row?.summed);
            return row?.stored ?? 'missing';
        };
        return [of(cash), of(card)];
    }

    const record = (account: string, category: string, amount: number): Promise<unknown> =>
        db.query(
            `INSERT INTO transactions (account_id, category_id, amount_minor, occurred_at)
             VALUES ($1, $2, $3, $4)`,
            [account, category, amount, AT],
        );

    it('is there, at zero, as soon as the account is', async () => {
        const rows = await db.query<{ balance: string }>(
            'SELECT balance_minor::text AS balance FROM account_balances',
        );

        expect(rows.rows).toEqual([{ balance: '0' }, { balance: '0' }]);
    });

    it('follows every insert, change and delete of a movement', async () => {
        expect(await balances()).toEqual(['0', '0']);

        // One statement with several rows of one account, and of both kinds.
        await db.query(
            `INSERT INTO transactions (account_id, category_id, amount_minor, occurred_at)
             VALUES ($1, $3, 1000, $5), ($1, $4, 300, $5), ($2, $3, 50, $5)`,
            [cash, card, salary, food, AT],
        );
        expect(await balances()).toEqual(['700', '50']);

        await record(cash, food, 100);
        await db.query(
            `INSERT INTO transfers (from_account_id, to_account_id, amount_minor, occurred_at)
             VALUES ($1, $2, 200, $3)`,
            [cash, card, AT],
        );
        expect(await balances()).toEqual(['400', '250']);

        // A change of the amount, of the account and of the category.
        await db.query('UPDATE transactions SET amount_minor = 150 WHERE amount_minor = 100');
        expect(await balances()).toEqual(['350', '250']);
        await db.query('UPDATE transactions SET account_id = $1 WHERE amount_minor = 150', [card]);
        expect(await balances()).toEqual(['500', '100']);
        await db.query('UPDATE transactions SET category_id = $1 WHERE amount_minor = 300', [
            salary,
        ]);
        expect(await balances()).toEqual(['1100', '100']);

        await db.query(
            'UPDATE transfers SET amount_minor = 500, from_account_id = $1, to_account_id = $2',
            [card, cash],
        );
        expect(await balances()).toEqual(['1800', '-600']);

        await db.query('DELETE FROM transfers');
        expect(await balances()).toEqual(['1300', '-100']);
        await db.query('DELETE FROM transactions');
        expect(await balances()).toEqual(['0', '0']);
    });

    it('cannot drift through a change of the kind of a category (T5-LIB-1)', async () => {
        await record(cash, food, 10);

        await expect(
            db.query("UPDATE categories SET kind = 'income' WHERE id = $1", [food]),
        ).rejects.toMatchObject({ code: '23514' });
        expect(await balances()).toEqual(['-10', '0']);
    });
});
