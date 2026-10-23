import type { Transfer } from '../domain/transfer.js';

/**
 * Storage of transfers; implemented by the storage layer in task #2.
 * @public A port: an adapter implements it in task #2, so nothing imports it yet.
 */
export interface TransferRepository {
    add(transfer: Transfer): Promise<void>;
    list(): Promise<readonly Transfer[]>;
}
