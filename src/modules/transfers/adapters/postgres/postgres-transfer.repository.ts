import { Injectable } from '@nestjs/common';
import { Money, type Page, type PageRequest, toPage } from '../../../../common/index.js';
import { Prisma, PrismaService } from '../../../../storage/index.js';
import type { Transfer } from '../../domain/transfer.js';
import type { TransferRepository } from '../../ports/transfer.repository.js';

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

    /** One statement, joined to the source account for its currency and its owner. */
    async list(userId: string, page: PageRequest): Promise<Page<Transfer>> {
        const [seenAt, seenId] = page.after ?? [];
        const where: Prisma.TransferWhereInput = { fromAccount: { userId } };
        if (seenAt !== undefined && seenId !== undefined) {
            where.OR = [
                { occurredAt: { lt: new Date(seenAt) } },
                { occurredAt: new Date(seenAt), id: { lt: seenId } },
            ];
        }
        const rows = await this.prisma.db.transfer.findMany({
            where,
            orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
            take: page.limit + 1,
            include: { fromAccount: { select: { currency: true } } },
        });
        const transfers = rows.map((row): Transfer => ({
            id: row.id,
            fromAccountId: row.fromAccountId,
            toAccountId: row.toAccountId,
            amount: Money.of(row.amountMinor, row.fromAccount.currency),
            occurredAt: row.occurredAt,
        }));
        return toPage(transfers, page.limit, (row) => [row.occurredAt.toISOString(), row.id]);
    }
}
