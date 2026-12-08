import { describe, expect, it } from 'vitest';
import {
    ConflictError,
    InvalidInputError,
    Money,
    NotFoundError,
    type Page,
    type PageRequest,
    TransactionRunner,
} from '../../src/common/domain/index.js';
import { BudgetsService } from '../../src/modules/budgets/budgets.service.js';
import {
    type Budget,
    type BudgetUsage,
    monthRange,
    newBudget,
    toBudgetUsageView,
    toBudgetView,
} from '../../src/modules/budgets/domain/budget.js';

const USER = 'user-1';
const FOOD = '00000000-0000-4000-8000-000000000001';
const INPUT = { categoryId: FOOD, month: '2026-10', limitMinor: '5000', currency: 'UAH' };
const uah = (amount: bigint): Money => Money.of(amount, 'UAH');
const budget: Budget = { id: 'b1', categoryId: FOOD, month: '2026-10', limit: uah(5000n) };

/** The service over fake ports, which record what they were asked and whether it was inside `run`. */
function service(options: { kind?: 'income' | 'expense' | null; page?: Page<BudgetUsage> } = {}) {
    const calls: string[] = [];
    let inside = false;
    const where = (name: string): void => {
        calls.push(`${name}${inside ? ' in transaction' : ''}`);
    };
    const saved: Budget[] = [];
    const requests: { userId: string; month: string; page: PageRequest }[] = [];

    class Runner extends TransactionRunner {
        async run<T>(work: () => Promise<T>): Promise<T> {
            inside = true;
            try {
                return await work();
            } finally {
                inside = false;
            }
        }
    }

    const subject = new BudgetsService(
        {
            save: (row) => {
                where('save');
                saved.push(row);
                // As the repository does for a second limit of a month: the ID stays.
                return Promise.resolve({ ...row, id: 'stored-id' });
            },
        },
        {
            kindOf: (userId, categoryId) => {
                where(`kindOf ${userId} ${categoryId}`);
                return Promise.resolve(options.kind === undefined ? 'expense' : options.kind);
            },
        },
        {
            budgetUsage: (userId, month, page) => {
                where('budgetUsage');
                requests.push({ userId, month, page });
                return Promise.resolve(options.page ?? { items: [], nextCursor: null });
            },
        },
        new Runner(),
    );
    return { subject, calls, saved, requests };
}

describe('T3-AC-2 budgets', () => {
    describe('month', () => {
        it('runs from the first instant of the month to the first instant of the next', () => {
            expect(monthRange('2026-04')).toEqual({
                from: new Date('2026-04-01T00:00:00.000Z'),
                to: new Date('2026-05-01T00:00:00.000Z'),
            });
        });

        it('ends December in the next year', () => {
            expect(monthRange('2026-12').to).toEqual(new Date('2027-01-01T00:00:00.000Z'));
        });

        it.each([
            ['a month that does not start a date', '2026-13'],
            ['month zero', '2026-00'],
            ['a month whose end is past year 9999', '9999-12'],
            ['text', 'october'],
            ['a prefix before the month', 'x2026-10'],
            ['a suffix after the month', '2026-100'],
        ])('refuses %s: invalid_month', (_case, month) => {
            expect(() => monthRange(month)).toThrow(
                expect.objectContaining({ code: 'invalid_month' }) as Error,
            );
        });
    });

    describe('domain', () => {
        it('builds a budget with a new ID, the limit as money and the month', () => {
            const first = newBudget(INPUT);

            expect(first).toEqual({
                id: expect.stringMatching(/^[0-9a-f-]{36}$/) as string,
                categoryId: FOOD,
                month: '2026-10',
                limit: uah(5000n),
            });
            expect(newBudget(INPUT).id).not.toBe(first.id);
        });

        it('refuses a budget of an unsupported month', () => {
            expect(() => newBudget({ ...INPUT, month: '2026-13' })).toThrow(InvalidInputError);
        });

        it('shows a budget with the amount as a string', () => {
            expect(toBudgetView(budget)).toEqual({
                id: 'b1',
                categoryId: FOOD,
                month: '2026-10',
                limit: { amountMinor: '5000', currency: 'UAH' },
            });
        });

        it.each([
            [1200n, '3800'],
            [5000n, '0'],
            [5001n, '-1'],
        ])('shows %s spent of 5000 as %s remaining', (spent, remaining) => {
            expect(toBudgetUsageView({ budget, spent: uah(spent) })).toEqual({
                categoryId: FOOD,
                month: '2026-10',
                limit: { amountMinor: '5000', currency: 'UAH' },
                spent: { amountMinor: spent.toString(), currency: 'UAH' },
                remaining: { amountMinor: remaining, currency: 'UAH' },
            });
        });
    });

    describe('set', () => {
        it('checks the category of the user and saves in one transaction', async () => {
            const { subject, calls, saved } = service();

            const view = await subject.set(USER, INPUT);

            expect(calls).toEqual([`kindOf ${USER} ${FOOD} in transaction`, 'save in transaction']);
            expect(saved).toHaveLength(1);
            expect(saved[0]).toMatchObject({ categoryId: FOOD, limit: uah(5000n) });
            // What the repository stored is shown, not what was sent to it.
            expect(view).toEqual({
                id: 'stored-id',
                categoryId: FOOD,
                month: '2026-10',
                limit: { amountMinor: '5000', currency: 'UAH' },
            });
        });

        it('answers not found for a category the user does not have, and saves nothing', async () => {
            const { subject, saved } = service({ kind: null });

            const refused = subject.set(USER, INPUT);

            await expect(refused).rejects.toThrow(NotFoundError);
            await expect(refused).rejects.toMatchObject({ code: 'category_not_found' });
            expect(saved).toEqual([]);
        });

        it('refuses a budget for an income category, and saves nothing', async () => {
            const { subject, saved } = service({ kind: 'income' });

            const refused = subject.set(USER, INPUT);

            await expect(refused).rejects.toThrow(ConflictError);
            await expect(refused).rejects.toMatchObject({ code: 'category_not_expense' });
            expect(saved).toEqual([]);
        });

        it('refuses an unsupported month before it reads anything', () => {
            const { subject, calls } = service();

            expect(() => subject.set(USER, { ...INPUT, month: '2026-13' })).toThrow(
                InvalidInputError,
            );
            expect(calls).toEqual([]);
        });
    });

    describe('usage', () => {
        const after = '00000000-0000-4000-8000-000000000002';
        const cursor = Buffer.from(JSON.stringify([after])).toString('base64url');

        it('asks one page of the month and shows spent and remaining', async () => {
            const { subject, calls, requests } = service({
                page: { items: [{ budget, spent: uah(700n) }], nextCursor: 'next' },
            });

            const page = await subject.usage(USER, '2026-10', { limit: 2, cursor });

            expect(calls).toEqual(['budgetUsage']);
            expect(requests).toEqual([
                { userId: USER, month: '2026-10', page: { limit: 2, after: [after] } },
            ]);
            expect(page).toEqual({
                items: [toBudgetUsageView({ budget, spent: uah(700n) })],
                nextCursor: 'next',
            });
        });

        it('refuses an unsupported month before it reads anything', async () => {
            const { subject, calls } = service();

            await expect(subject.usage(USER, '2026-13', { limit: 2 })).rejects.toMatchObject({
                code: 'invalid_month',
            });
            expect(calls).toEqual([]);
        });
    });
});
