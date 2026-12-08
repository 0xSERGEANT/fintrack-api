import { randomUUID } from 'node:crypto';
import { InvalidInputError, Money, type MoneyJson } from '../../../common/domain/index.js';

/**
 * Money moved between two different own accounts in one currency. One transfer changes both
 * balances, because balances are derived from movements (ADR 0005).
 */
export interface Transfer {
    readonly id: string;
    readonly fromAccountId: string;
    readonly toAccountId: string;
    readonly amount: Money;
    readonly occurredAt: Date;
}

/** A request to move money, as validated at the HTTP boundary. */
export interface CreateTransferInput {
    readonly fromAccountId: string;
    readonly toAccountId: string;
    readonly amountMinor: string;
    readonly occurredAt: string;
}

/** What the API shows of a transfer. */
export interface TransferView {
    readonly id: string;
    readonly fromAccountId: string;
    readonly toAccountId: string;
    readonly amount: MoneyJson;
    readonly occurredAt: string;
}

/** Two accounts must differ: checked before any account is read. */
export function assertDistinctAccounts(input: CreateTransferInput): void {
    if (input.fromAccountId === input.toAccountId) {
        throw new InvalidInputError('same_account', 'A transfer needs two different accounts');
    }
}

/** A transfer between two accounts of one currency, in that currency. */
export function newTransfer(
    from: { readonly id: string; readonly currency: string },
    to: { readonly id: string; readonly currency: string },
    input: CreateTransferInput,
): Transfer {
    if (from.currency !== to.currency) {
        throw new InvalidInputError(
            'currency_mismatch',
            `Cannot transfer from ${from.currency} to ${to.currency}`,
        );
    }
    return {
        id: randomUUID(),
        fromAccountId: from.id,
        toAccountId: to.id,
        amount: Money.fromJSON({ amountMinor: input.amountMinor, currency: from.currency }),
        occurredAt: new Date(input.occurredAt),
    };
}

export function toTransferView(transfer: Transfer): TransferView {
    return {
        id: transfer.id,
        fromAccountId: transfer.fromAccountId,
        toAccountId: transfer.toAccountId,
        amount: transfer.amount.toJSON(),
        occurredAt: transfer.occurredAt.toISOString(),
    };
}
