import { Injectable } from '@nestjs/common';
import { Money, type Page, type PageRequest, toPage } from '../../../../common/index.js';
import { Prisma, PrismaService } from '../../../../storage/index.js';
import type { Transfer } from '../../domain/transfer.js';
import type { TransferRepository } from '../../ports/transfer.repository.js';

interface TransferRow {
    id: string;
    fromAccountId: string;
    toAccountId: string;
    amountMinor: bigint;
    occurredAt: Date;
    currency: string;
}

@Injectable()
export class PostgresTransferRepository implements TransferRepository {
    constructor(private readonly prisma: PrismaService) {}

    async add(transfer: Transfer): Promise<void> {
        await this.prisma.db.transfer.create({
            data: {
                id: transfer.id,
                fromAccountId: transfer.fromAccountId,
                toAccountId: transfer.toAccountId,
                amountMinor: transfer.amount.amountMinor,
                occurredAt: transfer.occurredAt,
            },
        });
    }

    /**
     * One statement, joined to the source account for its currency and its owner. Written as SQL
     * because Prisma's `include` would send a second statement for the accounts.
     */
    async list(userId: string, page: PageRequest): Promise<Page<Transfer>> {
        const after =
            page.after === null
                ? Prisma.empty
                : Prisma.sql`AND (t.occurred_at, t.id) < (${page.after[0]}::timestamptz, ${page.after[1]}::uuid)`;
        const rows = await this.prisma.db.$queryRaw<TransferRow[]>(Prisma.sql`
            SELECT t.id, t.from_account_id AS "fromAccountId", t.to_account_id AS "toAccountId",
                   t.amount_minor AS "amountMinor", t.occurred_at AS "occurredAt", a.currency
            FROM transfers t
            JOIN accounts a ON a.id = t.from_account_id
            WHERE a.user_id = ${userId}::uuid ${after}
            ORDER BY t.occurred_at DESC, t.id DESC
            LIMIT ${page.limit + 1}
        `);
        const transfers = rows.map((row): Transfer => ({
            id: row.id,
            fromAccountId: row.fromAccountId,
            toAccountId: row.toAccountId,
            amount: Money.of(row.amountMinor, row.currency),
            occurredAt: row.occurredAt,
        }));
        return toPage(transfers, page.limit, (row) => [row.occurredAt.toISOString(), row.id]);
    }
}
