import type { Money } from '../../../common/domain/index.js';

/** One change of an account's balance: a transaction or one side of a transfer. */
export interface Movement {
    readonly source: 'transaction' | 'transfer';
    readonly sourceId: string;
    readonly occurredAt: Date;
    /** Signed: negative for an expense or an outgoing transfer. */
    readonly amount: Money;
}

/**
 * An account's movements in `[from, to)`. `closing` equals `opening` plus the sum of `movements`,
 * and equals the account balance at `to`.
 */
export interface Statement {
    readonly accountId: string;
    readonly from: Date;
    readonly to: Date;
    readonly opening: Money;
    readonly movements: readonly Movement[];
    readonly closing: Money;
}
