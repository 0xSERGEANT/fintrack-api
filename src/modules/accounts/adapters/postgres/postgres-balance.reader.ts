import { Injectable } from '@nestjs/common';
import { Money, type Page, type PageRequest, toPage } from '../../../../common/index.js';
import { Prisma, PrismaService } from '../../../../storage/index.js';
import type { Account, AccountWithBalance } from '../../domain/account.js';
import type { BalanceReader } from '../../ports/balance.reader.js';

/**
 * The balance of the account `id` (ADR 0005): income and incoming transfers add, expenses and
 * outgoing transfers subtract, a transaction's kind being its category's. `SUM` of a bigint is a
 * numeric, so the result is cast back to bigint and never passes through a JavaScript number.
 */
function balanceSql(id: Prisma.Sql): Prisma.Sql {
    return Prisma.sql`(
        COALESCE((
            SELECT SUM(CASE c.kind WHEN 'income' THEN t.amount_minor ELSE -t.amount_minor END)
            FROM transactions t JOIN categories c ON c.id = t.category_id
            WHERE t.account_id = ${id}
        ), 0)
        + COALESCE((SELECT SUM(x.amount_minor) FROM transfers x WHERE x.to_account_id = ${id}), 0)
        - COALESCE((SELECT SUM(x.amount_minor) FROM transfers x WHERE x.from_account_id = ${id}), 0)
    )::bigint`;
}

interface AccountRow {
    id: string;
    name: string;
    currency: string;
    archivedAt: Date | null;
    balance: bigint;
}

@Injectable()
export class PostgresBalanceReader implements BalanceReader {
    constructor(private readonly prisma: PrismaService) {}

    async balanceOf(account: Account): Promise<Money> {
        const rows = await this.prisma.db.$queryRaw<
            { balance: bigint }[]
        >`SELECT ${balanceSql(Prisma.sql`${account.id}::uuid`)} AS balance`;
        return Money.of(rows[0]?.balance ?? 0n, account.currency);
    }

    /**
     * One statement: the page of accounts is cut first, then each of its rows gets its balance, so
     * the cost follows the page, not the history.
     */
    async listWithBalances(userId: string, page: PageRequest): Promise<Page<AccountWithBalance>> {
        const after =
            page.after === null ? Prisma.empty : Prisma.sql`AND id > ${page.after[0]}::uuid`;
        const rows = await this.prisma.db.$queryRaw<AccountRow[]>(Prisma.sql`
            SELECT a.id, a.name, a.currency, a.archived_at AS "archivedAt",
                   ${balanceSql(Prisma.raw('a.id'))} AS balance
            FROM (
                SELECT id, name, currency, archived_at FROM accounts
                WHERE user_id = ${userId}::uuid ${after}
                ORDER BY id
                LIMIT ${page.limit + 1}
            ) a
            ORDER BY a.id
        `);
        const { items, nextCursor } = toPage(rows, page.limit, (row) => [row.id]);
        return {
            items: items.map((row) => ({
                account: {
                    id: row.id,
                    userId,
                    name: row.name,
                    currency: row.currency,
                    archivedAt: row.archivedAt,
                },
                balance: Money.of(row.balance, row.currency),
            })),
            nextCursor,
        };
    }
}
