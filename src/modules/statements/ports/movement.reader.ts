import type { Money } from '../../../common/index.js';
import type { Movement } from '../domain/statement.js';

/**
 * Movements of an account, read from transactions and transfers. A reader port (rule B3): query
 * methods only, implemented by storage, read in one consistent snapshot.
 * @public A port: an adapter implements it in task #2, so nothing imports it yet.
 */
export interface MovementReader {
    /** Sum of all movements before `at`: the opening balance of a statement starting at `at`. */
    balanceBefore(accountId: string, at: Date): Promise<Money>;
    /** Movements in `[from, to)`, oldest first. */
    movementsBetween(accountId: string, from: Date, to: Date): Promise<readonly Movement[]>;
}
