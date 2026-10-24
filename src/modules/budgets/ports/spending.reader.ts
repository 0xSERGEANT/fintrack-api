import type { Money } from '../../../common/index.js';

/**
 * Expenses per category in a month, read from transactions. A reader port (rule B3): query
 * methods only, implemented by storage, so budgets does not import transactions.
 * @public A port: an adapter implements it in task #2, so nothing imports it yet.
 */
export interface SpendingReader {
    /** Sums of expense transactions by category ID; transfers are not expenses. */
    spentByCategory(month: string): Promise<ReadonlyMap<string, Money>>;
}
