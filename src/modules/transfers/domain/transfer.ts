import type { Money } from '../../../common/domain/index.js';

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
