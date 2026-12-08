import type { Money } from '../../../common/domain/index.js';
import type { Movement } from '../domain/statement.js';

/** Injection token of the `MovementReader` adapter. */
export const MOVEMENT_READER = Symbol('MovementReader');

/**
 * Movements of an account, read from transactions and transfers. A reader port (rule B3): query
 * methods only, so statements does not import those modules; the service reads them in one
 * consistent unit.
 * @public A port: adapters implement it, and the module wires one of them.
 */
export interface MovementReader {
    /** Sum of all movements before `at`: the opening balance of a statement starting at `at`. */
    balanceBefore(accountId: string, at: Date): Promise<Money>;
    /** Movements in `[from, to)`, oldest first (`occurredAt`, then `sourceId`). */
    movementsBetween(accountId: string, from: Date, to: Date): Promise<readonly Movement[]>;
}
