import { InvalidInputError, Money, type MoneyJson } from '../../../common/domain/index.js';

/** One change of an account's balance: a transaction or one side of a transfer. */
export interface Movement {
    readonly source: 'transaction' | 'transfer';
    readonly sourceId: string;
    /** ISO 8601 in UTC with milliseconds, as the API shows it: a year has thousands of them. */
    readonly occurredAt: string;
    /** Signed: negative for an expense or an outgoing transfer. */
    readonly amount: Money;
}

/** The account a statement is built for. */
export interface StatementAccount {
    readonly id: string;
    readonly currency: string;
}

/** What the API shows of a statement; closing = opening + the movements of the period. */
export interface StatementView {
    readonly accountId: string;
    readonly currency: string;
    readonly from: string;
    readonly to: string;
    readonly opening: MoneyJson;
    readonly movements: readonly {
        readonly source: 'transaction' | 'transfer';
        readonly sourceId: string;
        readonly occurredAt: string;
        readonly amount: MoneyJson;
    }[];
    readonly closing: MoneyJson;
}

/** The period is `[from, to)`: an empty one is allowed, one that ends before it starts is not. */
export function assertPeriod(from: Date, to: Date): void {
    if (from.getTime() > to.getTime()) {
        throw new InvalidInputError('invalid_period', '"from" must not be after "to"');
    }
}

/** Closing is opening plus every movement of the period, so the statement always adds up. */
export function buildStatement(
    account: StatementAccount,
    from: Date,
    to: Date,
    opening: Money,
    movements: readonly Movement[],
): StatementView {
    const closing = movements.reduce((balance, movement) => balance.plus(movement.amount), opening);
    return {
        accountId: account.id,
        currency: account.currency,
        from: from.toISOString(),
        to: to.toISOString(),
        opening: opening.toJSON(),
        movements: movements.map((movement) => ({
            source: movement.source,
            sourceId: movement.sourceId,
            occurredAt: movement.occurredAt,
            amount: movement.amount.toJSON(),
        })),
        closing: closing.toJSON(),
    };
}
