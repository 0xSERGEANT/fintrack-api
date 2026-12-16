/** Public API of the accounts module; other modules import only from here (rule B1). */
export { AccountsService } from '@fintrack/accounts';
export { AccountsModule } from './accounts.module.js';
/** @public A port: adapters implement it, and the module wires one of them. */
export type { AccountRepository, BalanceReader } from '@fintrack/accounts';
