import { randomUUID } from 'node:crypto';
import { Money, type MoneyJson } from '../../../common/domain/index.js';

/**
 * Income or an expense on one account. Its kind comes from its category and its currency from its
 * account; the amount is always greater than zero.
 */
export interface Transaction {
    readonly id: string;
    readonly accountId: string;
    readonly categoryId: string;
    readonly amount: Money;
    readonly occurredAt: Date;
    readonly note: string | null;
}

/** A request to record a transaction, as validated at the HTTP boundary. */
export interface RecordTransactionInput {
    readonly accountId: string;
    readonly categoryId: string;
    readonly amountMinor: string;
    readonly occurredAt: string;
    readonly note?: string | undefined;
}

/** What the API shows of a transaction. */
export interface TransactionView {
    readonly id: string;
    readonly accountId: string;
    readonly categoryId: string;
    readonly amount: MoneyJson;
    readonly occurredAt: string;
    readonly note: string | null;
}

/** A transaction in the currency of its account; an amount out of range is refused. */
export function newTransaction(
    account: { readonly id: string; readonly currency: string },
    input: RecordTransactionInput,
): Transaction {
    return {
        id: randomUUID(),
        accountId: account.id,
        categoryId: input.categoryId,
        amount: Money.fromJSON({ amountMinor: input.amountMinor, currency: account.currency }),
        occurredAt: new Date(input.occurredAt),
        note: input.note === undefined || input.note === '' ? null : input.note,
    };
}

export function toTransactionView(transaction: Transaction): TransactionView {
    return {
        id: transaction.id,
        accountId: transaction.accountId,
        categoryId: transaction.categoryId,
        amount: transaction.amount.toJSON(),
        occurredAt: transaction.occurredAt.toISOString(),
        note: transaction.note,
    };
}
