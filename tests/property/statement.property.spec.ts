import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { MemoryStatementAccountReader } from '../../src/modules/statements/adapters/memory/memory-account.reader.js';
import { MemoryMovementReader } from '../../src/modules/statements/adapters/memory/memory-movement.reader.js';
import { StatementsService } from '../../src/modules/statements/statements.service.js';
import { MemoryDatabase } from '../../src/storage/index.js';
import { MemoryTransactionRunner } from '../../src/storage/memory-transaction-runner.js';
import '../support/fast-check-seed.js';

const USER = 'user-1';
const ACCOUNT = 'account-1';

/** Few distinct hours, so movements often fall exactly on `from` or `to`. */
const hour = fc.integer({ min: 0, max: 48 });
const at = (n: number): Date => new Date(Date.UTC(2026, 9, 1, n));

interface Row {
    hour: number;
    kind: 'income' | 'expense';
    amountMinor: bigint;
}

const movement: fc.Arbitrary<Row> = fc.record({
    hour,
    kind: fc.constantFrom('income' as const, 'expense' as const),
    amountMinor: fc.bigInt({ min: 1n, max: 10n ** 15n }),
});

function bookOf(movements: readonly Row[]): StatementsService {
    const db = new MemoryDatabase();
    db.accounts.set(ACCOUNT, {
        id: ACCOUNT,
        userId: USER,
        name: 'Card',
        currency: 'UAH',
        archivedAt: null,
    });
    for (const kind of ['income', 'expense'] as const) {
        db.categories.set(kind, { id: kind, userId: USER, name: kind, kind });
    }
    movements.forEach((row, index) => {
        db.transactions.set(String(index), {
            id: String(index),
            accountId: ACCOUNT,
            categoryId: row.kind,
            amountMinor: row.amountMinor,
            occurredAt: at(row.hour),
            note: null,
        });
    });
    return new StatementsService(
        new MemoryStatementAccountReader(db),
        new MemoryMovementReader(db),
        new MemoryTransactionRunner(),
    );
}

const signed = (row: Row): bigint => (row.kind === 'income' ? row.amountMinor : -row.amountMinor);
const total = (rows: readonly Row[]): bigint => rows.reduce((sum, row) => sum + signed(row), 0n);

describe('T3-AC-3 a statement adds up: opening plus movements is closing', () => {
    it('opens with what came before `from` and lists exactly `[from, to)`', async () => {
        await fc.assert(
            fc.asyncProperty(
                fc.array(movement, { maxLength: 30 }),
                hour,
                hour,
                async (movements, one, other) => {
                    const [start, end] = one <= other ? [one, other] : [other, one];

                    const view = await bookOf(movements).statement(USER, {
                        accountId: ACCOUNT,
                        from: at(start).toISOString(),
                        to: at(end).toISOString(),
                    });

                    const inside = movements.filter((row) => row.hour >= start && row.hour < end);
                    const listed = view.movements.reduce(
                        (sum, row) => sum + BigInt(row.amount.amountMinor),
                        0n,
                    );
                    expect(BigInt(view.opening.amountMinor)).toBe(
                        total(movements.filter((row) => row.hour < start)),
                    );
                    expect(view.movements).toHaveLength(inside.length);
                    expect(listed).toBe(total(inside));
                    expect(BigInt(view.closing.amountMinor)).toBe(
                        BigInt(view.opening.amountMinor) + listed,
                    );
                },
            ),
        );
    });

    it('closes one period where the next one opens', async () => {
        await fc.assert(
            fc.asyncProperty(
                fc.array(movement, { maxLength: 20 }),
                hour,
                async (movements, cut) => {
                    const book = bookOf(movements);
                    const period = (from: number, to: number) =>
                        book.statement(USER, {
                            accountId: ACCOUNT,
                            from: at(from).toISOString(),
                            to: at(to).toISOString(),
                        });

                    const first = await period(0, cut);
                    const second = await period(cut, 49);

                    expect(second.opening).toEqual(first.closing);
                    expect(BigInt(second.closing.amountMinor)).toBe(total(movements));
                },
            ),
        );
    });
});
