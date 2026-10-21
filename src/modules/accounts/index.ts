/** Public API of the accounts module; other modules import only from here (rule B1). */
export { AccountsModule } from './accounts.module.js';
export { AccountsService } from './accounts.service.js';
export type { Account } from './domain/account.js';
export type { AccountRepository } from './ports/account.repository.js';
export type { BalanceReader } from './ports/balance.reader.js';
