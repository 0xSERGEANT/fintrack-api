/** Public API of the accounts module; other modules import only from here (rule B1). */
export { AccountsModule } from './accounts.module.js';
export { AccountsService } from './accounts.service.js';
/** @public A port: an adapter implements it in task #2, so nothing imports it yet. */
export type { AccountRepository } from './ports/account.repository.js';
/** @public A port: an adapter implements it in task #2, so nothing imports it yet. */
export type { BalanceReader } from './ports/balance.reader.js';
