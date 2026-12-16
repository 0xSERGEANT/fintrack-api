import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { MemoryAccountRepository } from '../../src/modules/accounts/adapters/memory/memory-account.repository.js';
import { MemoryBalanceReader } from '../../src/modules/accounts/adapters/memory/memory-balance.reader.js';
import { AccountsService } from '../../src/modules/accounts/accounts.service.js';
import { MemoryTransferRepository } from '../../src/modules/transfers/adapters/memory/memory-transfer.repository.js';
import { TransfersService } from '../../src/modules/transfers/transfers.service.js';
import { MemoryDatabase } from '../../src/storage/index.js';
import { MemoryIdempotencyStore } from '../../src/storage/memory-idempotency-store.js';
import { MemoryTransactionRunner } from '../../src/storage/memory-transaction-runner.js';
import '../support/fast-check-seed.js';

const USER = 'user-1';
const IDS = ['a', 'b', 'c'] as const;

const transfer = fc
    .record({
        from: fc.constantFrom(...IDS),
        to: fc.constantFrom(...IDS),
        amountMinor: fc.bigInt({ min: 1n, max: 10n ** 15n }),
    })
    .filter(({ from, to }) => from !== to);

function bank() {
    const db = new MemoryDatabase();
    for (const id of IDS) {
        db.accounts.set(id, { id, userId: USER, name: id, currency: 'UAH', archivedAt: null });
    }
    const runner = new MemoryTransactionRunner();
    const accounts = new AccountsService(
        new MemoryAccountRepository(db),
        new MemoryBalanceReader(db),
        runner,
    );
    const transfers = new TransfersService(
        accounts,
        new MemoryTransferRepository(db),
        new MemoryIdempotencyStore(db),
        runner,
    );
    const balances = async (): Promise<Record<string, bigint>> => {
        const page = await accounts.list(USER, { limit: IDS.length });
        return Object.fromEntries(
            page.items.map((item) => [item.id, BigInt(item.balance.amountMinor)]),
        );
    };
    return { transfers, balances };
}

describe('T3-AC-3 a transfer keeps the sum of balances', () => {
    it('takes the amount from one account and gives it to the other, whatever came before', async () => {
        await fc.assert(
            fc.asyncProperty(fc.array(transfer, { maxLength: 15 }), async (steps) => {
                const { transfers, balances } = bank();
                const expected: Record<string, bigint> = { a: 0n, b: 0n, c: 0n };

                for (const { from, to, amountMinor } of steps) {
                    await transfers.create(
                        USER,
                        {
                            fromAccountId: from,
                            toAccountId: to,
                            amountMinor: amountMinor.toString(),
                            occurredAt: '2026-10-01T00:00:00.000Z',
                        },
                        undefined,
                    );
                    expected[from] = (expected[from] ?? 0n) - amountMinor;
                    expected[to] = (expected[to] ?? 0n) + amountMinor;

                    const now = await balances();
                    expect(now).toEqual(expected);
                    expect(Object.values(now).reduce((sum, value) => sum + value, 0n)).toBe(0n);
                }
            }),
        );
    });
});
