/** Public API of the transfers module; no domain module imports it (rule B4). */
export { TransfersModule } from './transfers.module.js';
/** @public A port: an adapter implements it in task #2, so nothing imports it yet. */
export type { TransferRepository } from './ports/transfer.repository.js';
