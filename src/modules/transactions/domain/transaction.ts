import type { Money } from '../../../common/domain/index.js';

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
