import { Injectable } from '@nestjs/common';
import { Money } from '../../../../common/index.js';
import { MemoryDatabase } from '../../../../storage/index.js';
import type { Movement } from '../../domain/statement.js';
import type { MovementReader } from '../../ports/movement.reader.js';

/**
 * Reads the movements from the shared in-memory database: income and incoming transfers are
 * positive, expenses and outgoing transfers negative; a transaction's kind is its category's.
 */
@Injectable()
export class MemoryMovementReader implements MovementReader {
    constructor(private readonly db: MemoryDatabase) {}

    balanceBefore(accountId: string, at: Date): Promise<Money> {
        const sum = this.movements(accountId)
            .filter((movement) => movement.occurredAt.getTime() < at.getTime())
            .reduce((total, movement) => total + movement.signedMinor, 0n);
        return Promise.resolve(Money.of(sum, this.currencyOf(accountId)));
    }

    movementsBetween(accountId: string, from: Date, to: Date): Promise<readonly Movement[]> {
        const currency = this.currencyOf(accountId);
        return Promise.resolve(
            this.movements(accountId)
                .filter(
                    (movement) =>
                        movement.occurredAt.getTime() >= from.getTime() &&
                        movement.occurredAt.getTime() < to.getTime(),
                )
                .sort(
                    (a, b) =>
                        a.occurredAt.getTime() - b.occurredAt.getTime() ||
                        (a.sourceId < b.sourceId ? -1 : a.sourceId > b.sourceId ? 1 : 0),
                )
                .map((movement) => ({
                    source: movement.source,
                    sourceId: movement.sourceId,
                    occurredAt: movement.occurredAt.toISOString(),
                    amount: Money.of(movement.signedMinor, currency),
                })),
        );
    }

    private currencyOf(accountId: string): string {
        return this.db.accounts.get(accountId)?.currency ?? '';
    }

    private movements(accountId: string): {
        source: 'transaction' | 'transfer';
        sourceId: string;
        occurredAt: Date;
        signedMinor: bigint;
    }[] {
        const found: ReturnType<MemoryMovementReader['movements']> = [];
        for (const row of this.db.transactions.values()) {
            if (row.accountId === accountId) {
                const income = this.db.categories.get(row.categoryId)?.kind === 'income';
                found.push({
                    source: 'transaction',
                    sourceId: row.id,
                    occurredAt: row.occurredAt,
                    signedMinor: income ? row.amountMinor : -row.amountMinor,
                });
            }
        }
        for (const row of this.db.transfers.values()) {
            if (row.toAccountId === accountId) {
                found.push({
                    source: 'transfer',
                    sourceId: row.id,
                    occurredAt: row.occurredAt,
                    signedMinor: row.amountMinor,
                });
            }
            if (row.fromAccountId === accountId) {
                found.push({
                    source: 'transfer',
                    sourceId: row.id,
                    occurredAt: row.occurredAt,
                    signedMinor: -row.amountMinor,
                });
            }
        }
        return found;
    }
}
