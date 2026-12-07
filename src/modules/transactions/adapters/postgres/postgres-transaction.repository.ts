import { Injectable } from '@nestjs/common';
import { Money, type Page, type PageRequest, toPage } from '../../../../common/index.js';
import { Prisma, PrismaService } from '../../../../storage/index.js';
import type { Transaction } from '../../domain/transaction.js';
import type {
    TransactionFilter,
    TransactionRepository,
} from '../../ports/transaction.repository.js';

@Injectable()
export class PostgresTransactionRepository implements TransactionRepository {
    constructor(private readonly prisma: PrismaService) {}

    async add(transaction: Transaction): Promise<void> {
        await this.prisma.db.transaction.create({
            data: {
                id: transaction.id,
                accountId: transaction.accountId,
                categoryId: transaction.categoryId,
                amountMinor: transaction.amount.amountMinor,
                occurredAt: transaction.occurredAt,
                note: transaction.note,
            },
        });
    }

    /**
     * One statement, joined to the account for its currency and its owner: the keyset
     * `(occurred_at, id) < (after)` over the index of the list, whatever the page depth.
     */
    async list(
        userId: string,
        filter: TransactionFilter,
        page: PageRequest,
    ): Promise<Page<Transaction>> {
        const [seenAt, seenId] = page.after ?? [];
        const where: Prisma.TransactionWhereInput = { account: { userId } };
        if (filter.accountId !== undefined) {
            where.accountId = filter.accountId;
        }
        if (seenAt !== undefined && seenId !== undefined) {
            where.OR = [
                { occurredAt: { lt: new Date(seenAt) } },
                { occurredAt: new Date(seenAt), id: { lt: seenId } },
            ];
        }
        const rows = await this.prisma.db.transaction.findMany({
            where,
            orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
            take: page.limit + 1,
            include: { account: { select: { currency: true } } },
        });
        const transactions = rows.map((row): Transaction => ({
            id: row.id,
            accountId: row.accountId,
            categoryId: row.categoryId,
            amount: Money.of(row.amountMinor, row.account.currency),
            occurredAt: row.occurredAt,
            note: row.note,
        }));
        return toPage(transactions, page.limit, (row) => [row.occurredAt.toISOString(), row.id]);
    }
}
