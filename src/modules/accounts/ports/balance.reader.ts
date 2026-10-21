import type { Money } from '../../../common/index.js';

/**
 * Balances derived from transactions and transfers (ADR 0005). A reader port: query methods only,
 * implemented by storage, so accounts does not import the modules that own those movements.
 */
export interface BalanceReader {
    balanceOf(accountId: string): Promise<Money>;
}
