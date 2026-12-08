/** Public API of the transfers module; no domain module imports it (rule B4). */
export { TransfersModule } from './transfers.module.js';
/** @public A port: adapters implement it, and the module wires one of them. */
export type { TransferRepository } from './ports/transfer.repository.js';
