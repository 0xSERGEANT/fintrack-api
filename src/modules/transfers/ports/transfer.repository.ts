import type { Transfer } from '../domain/transfer.js';

/** Storage of transfers; implemented by the storage layer in task #2. */
export interface TransferRepository {
    add(transfer: Transfer): Promise<void>;
    list(): Promise<readonly Transfer[]>;
}
