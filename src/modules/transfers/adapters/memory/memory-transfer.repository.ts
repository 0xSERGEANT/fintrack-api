import { Injectable } from '@nestjs/common';
import { Money, type Page, type PageRequest } from '../../../../common/index.js';
import { MemoryDatabase, pageByNewest } from '../../../../storage/index.js';
import type { Transfer } from '../../domain/transfer.js';
import type { TransferRepository } from '../../ports/transfer.repository.js';

@Injectable()
export class MemoryTransferRepository implements TransferRepository {
    constructor(private readonly db: MemoryDatabase) {}

    add(transfer: Transfer): Promise<void> {
        this.db.transfers.set(transfer.id, {
            id: transfer.id,
            fromAccountId: transfer.fromAccountId,
            toAccountId: transfer.toAccountId,
            amountMinor: transfer.amount.amountMinor,
            occurredAt: transfer.occurredAt,
        });
        return Promise.resolve();
    }

    list(userId: string, page: PageRequest): Promise<Page<Transfer>> {
        const currencies = new Map(
            [...this.db.accounts.values()]
                .filter((account) => account.userId === userId)
                .map((account) => [account.id, account.currency]),
        );
        const rows = [...this.db.transfers.values()].filter((row) =>
            currencies.has(row.fromAccountId),
        );
        const { items, nextCursor } = pageByNewest(rows, page);
        return Promise.resolve({
            items: items.map((row) => ({
                id: row.id,
                fromAccountId: row.fromAccountId,
                toAccountId: row.toAccountId,
                amount: Money.of(row.amountMinor, currencies.get(row.fromAccountId) ?? ''),
                occurredAt: row.occurredAt,
            })),
            nextCursor,
        });
    }
}
