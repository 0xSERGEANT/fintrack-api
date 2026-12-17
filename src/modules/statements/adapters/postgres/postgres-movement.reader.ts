import { Injectable } from '@nestjs/common';
import { Money } from '../../../../common/index.js';
import { Prisma, PrismaService } from '../../../../storage/index.js';
import type { Movement } from '../../domain/statement.js';
import type { MovementReader } from '../../ports/movement.reader.js';

/** A movement in the JSON of the database: source, ID, time in ms, and the amount as text (a bigint). */
type MovementTuple = ['transaction' | 'transfer', string, number, string];

@Injectable()
export class PostgresMovementReader implements MovementReader {
    constructor(private readonly prisma: PrismaService) {}

    /** The opening balance: every movement before `at`, summed in one statement. */
    async balanceBefore(accountId: string, at: Date): Promise<Money> {
        const rows = await this.prisma.db.$queryRaw<{ currency: string; balance: bigint }[]>`
            SELECT a.currency,
                   (
                       COALESCE((
                           SELECT SUM(CASE c.kind WHEN 'income' THEN t.amount_minor ELSE -t.amount_minor END)
                           FROM transactions t JOIN categories c ON c.id = t.category_id
                           WHERE t.account_id = a.id AND t.occurred_at < ${at}
                       ), 0)
                       + COALESCE((SELECT SUM(x.amount_minor) FROM transfers x
                                   WHERE x.to_account_id = a.id AND x.occurred_at < ${at}), 0)
                       - COALESCE((SELECT SUM(x.amount_minor) FROM transfers x
                                   WHERE x.from_account_id = a.id AND x.occurred_at < ${at}), 0)
                   )::bigint AS balance
            FROM accounts a
            WHERE a.id = ${accountId}::uuid
        `;
        const row = rows[0];
        return Money.of(row?.balance ?? 0n, row?.currency ?? 'XXX');
    }

    /**
     * Transactions and both sides of transfers in `[from, to)`, signed, oldest first. They come as
     * one JSON text: a year has thousands of them, and a row of its own for each kept the process
     * busy with the driver and the garbage collector (T5-PERF-4).
     */
    async movementsBetween(accountId: string, from: Date, to: Date): Promise<readonly Movement[]> {
        const rows = await this.prisma.db.$queryRaw<
            { currency: string; movements: string }[]
        >(Prisma.sql`
            SELECT a.currency,
                   '[' || string_agg(
                       '["' || m.source || '","' || m."sourceId" || '",'
                           || (EXTRACT(EPOCH FROM m."occurredAt") * 1000)::bigint
                           || ',"' || m.amount || '"]',
                       ',' ORDER BY m."occurredAt", m."sourceId"
                   ) || ']' AS movements
            FROM (
                SELECT 'transaction' AS source, t.id AS "sourceId", t.occurred_at AS "occurredAt",
                       (CASE c.kind WHEN 'income' THEN t.amount_minor ELSE -t.amount_minor END)::bigint AS amount
                FROM transactions t JOIN categories c ON c.id = t.category_id
                WHERE t.account_id = ${accountId}::uuid
                  AND t.occurred_at >= ${from} AND t.occurred_at < ${to}
                UNION ALL
                SELECT 'transfer', x.id, x.occurred_at,
                       (CASE WHEN x.to_account_id = ${accountId}::uuid THEN x.amount_minor ELSE -x.amount_minor END)::bigint
                FROM transfers x
                WHERE (x.to_account_id = ${accountId}::uuid OR x.from_account_id = ${accountId}::uuid)
                  AND x.occurred_at >= ${from} AND x.occurred_at < ${to}
            ) m
            JOIN accounts a ON a.id = ${accountId}::uuid
            GROUP BY a.currency
        `);
        return rows.flatMap(({ currency, movements }) =>
            (JSON.parse(movements) as MovementTuple[]).map(
                ([source, sourceId, occurredAt, amount]) => ({
                    source,
                    sourceId,
                    occurredAt: new Date(occurredAt),
                    amount: Money.of(BigInt(amount), currency),
                }),
            ),
        );
    }
}
