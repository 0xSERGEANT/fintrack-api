import { Injectable } from '@nestjs/common';
import { Money, type Page, type PageRequest, toPage } from '../../../../common/index.js';
import { Prisma, PrismaService } from '../../../../storage/index.js';
import type { Transaction } from '../../domain/transaction.js';
import type {
    TransactionFilter,
    TransactionRepository,
} from '../../ports/transaction.repository.js';

interface TransactionRow {
    id: string;
    accountId: string;
    categoryId: string;
    amountMinor: bigint;
    occurredAt: Date;
    note: string | null;
    currency: string;
}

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
     * `(occurred_at, id) < (after)` over the index of the list, whatever the page depth. Written
     * as SQL because Prisma's `include` would send a second statement for the accounts.
     */
    async list(
        userId: string,
        filter: TransactionFilter,
        page: PageRequest,
    ): Promise<Page<Transaction>> {
        const onAccount =
            filter.accountId === undefined
                ? Prisma.empty
                : Prisma.sql`AND t.account_id = ${filter.accountId}::uuid`;
        const after =
            page.after === null
                ? Prisma.empty
                : Prisma.sql`AND (t.occurred_at, t.id) < (${page.after[0]}::timestamptz, ${page.after[1]}::uuid)`;
        const rows = await this.prisma.db.$queryRaw<TransactionRow[]>(Prisma.sql`
            SELECT t.id, t.account_id AS "accountId", t.category_id AS "categoryId",
                   t.amount_minor AS "amountMinor", t.occurred_at AS "occurredAt", t.note,
                   a.currency
            FROM transactions t
            JOIN accounts a ON a.id = t.account_id
            WHERE a.user_id = ${userId}::uuid ${onAccount} ${after}
            ORDER BY t.occurred_at DESC, t.id DESC
            LIMIT ${page.limit + 1}
        `);
        const transactions = rows.map((row): Transaction => ({
            id: row.id,
            accountId: row.accountId,
            categoryId: row.categoryId,
            amount: Money.of(row.amountMinor, row.currency),
            occurredAt: row.occurredAt,
            note: row.note,
        }));
        return toPage(transactions, page.limit, (row) => [row.occurredAt.toISOString(), row.id]);
    }
}
