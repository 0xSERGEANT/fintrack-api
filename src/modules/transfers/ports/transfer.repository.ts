import type { Page, PageRequest } from '../../../common/domain/index.js';
import type { Transfer } from '../domain/transfer.js';

/** Injection token of the `TransferRepository` adapter. */
export const TRANSFER_REPOSITORY = Symbol('TransferRepository');

/**
 * Storage of transfers. A transfer belongs to the user through its accounts. The memory adapter
 * keeps them in the shared in-memory database, the postgres adapter in the `transfers` table.
 * @public A port: adapters implement it, and the module wires one of them.
 */
export interface TransferRepository {
    add(transfer: Transfer): Promise<void>;
    /** One page of the user's transfers, newest first (`occurredAt`, then `id`, descending). */
    list(userId: string, page: PageRequest): Promise<Page<Transfer>>;
}
