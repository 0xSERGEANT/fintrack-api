import type { Money } from '../../../common/domain/index.js';

/** One change of an account's balance: a transaction or one side of a transfer. */
export interface Movement {
    readonly source: 'transaction' | 'transfer';
    readonly sourceId: string;
    readonly occurredAt: Date;
    /** Signed: negative for an expense or an outgoing transfer. */
    readonly amount: Money;
}
