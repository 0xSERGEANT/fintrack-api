/** Public API of the transfers module; no domain module imports it (rule B4). */
export type { Transfer } from './domain/transfer.js';
export type { TransferRepository } from './ports/transfer.repository.js';
export { TransfersModule } from './transfers.module.js';
