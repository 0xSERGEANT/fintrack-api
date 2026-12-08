import { Injectable } from '@nestjs/common';
import { Money, type Page, type PageRequest, toPage } from '../../../../common/index.js';
import { Prisma, PrismaService } from '../../../../storage/index.js';
import { type BudgetUsage, monthRange } from '../../domain/budget.js';
import type { SpendingReader } from '../../ports/spending.reader.js';

interface UsageRow {
    id: string;
    categoryId: string;
    month: string;
    currency: string;
    limitMinor: bigint;
    spent: bigint;
}

@Injectable()
export class PostgresSpendingReader implements SpendingReader {
    constructor(private readonly prisma: PrismaService) {}

    /**
     * One statement: the page of budgets is cut first, then joined to the expenses of the month
     * of its categories, summed per category and currency over the index of `category_id` and
     * `occurred_at`. Transfers are not transactions, and a budget's category is an expense one,
     * so every transaction of it is an expense.
     */
    async budgetUsage(
        userId: string,
        month: string,
        page: PageRequest,
    ): Promise<Page<BudgetUsage>> {
        const { from, to } = monthRange(month);
        const after =
            page.after === null
                ? Prisma.empty
                : Prisma.sql`AND b.category_id > ${page.after[0]}::uuid`;
        const rows = await this.prisma.db.$queryRaw<UsageRow[]>(Prisma.sql`
            WITH page AS (
                SELECT b.id, b.category_id, b.month, b.currency, b.limit_minor
                FROM budgets b JOIN categories c ON c.id = b.category_id
                WHERE b.month = ${month} AND c.user_id = ${userId}::uuid ${after}
                ORDER BY b.category_id
                LIMIT ${page.limit + 1}
            )
            SELECT p.id, p.category_id AS "categoryId", p.month, p.currency,
                   p.limit_minor AS "limitMinor",
                   COALESCE(s.spent, 0)::bigint AS spent
            FROM page p
            LEFT JOIN (
                SELECT t.category_id, a.currency, SUM(t.amount_minor) AS spent
                FROM transactions t JOIN accounts a ON a.id = t.account_id
                WHERE t.category_id IN (SELECT category_id FROM page)
                  AND t.occurred_at >= ${from} AND t.occurred_at < ${to}
                GROUP BY t.category_id, a.currency
            ) s ON s.category_id = p.category_id AND s.currency = p.currency
            ORDER BY p.category_id
        `);
        const { items, nextCursor } = toPage(rows, page.limit, (row) => [row.categoryId]);
        return {
            items: items.map((row) => ({
                budget: {
                    id: row.id,
                    categoryId: row.categoryId,
                    month: row.month,
                    limit: Money.of(row.limitMinor, row.currency),
                },
                spent: Money.of(row.spent, row.currency),
            })),
            nextCursor,
        };
    }
}
