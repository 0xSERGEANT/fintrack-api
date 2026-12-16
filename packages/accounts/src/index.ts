/**
 * The public contract of `@fintrack/accounts` (ADR 0015): the use cases of accounts, the ports
 * they need and the types they speak. Nothing else of the package may be imported.
 */
export {
    type AccountsDependencies,
    AccountsService,
    createAccountsService,
} from './accounts.service.js';
export {
    type Account,
    type AccountView,
    type AccountWithBalance,
    openAccount,
    toAccountView,
} from './domain/account.js';
export {
    ConflictError,
    DomainError,
    type DomainErrorKind,
    InvalidInputError,
    NotFoundError,
    UnauthenticatedError,
    UnavailableError,
    UnprocessableError,
} from './kernel/errors.js';
export { MAX_MINOR, MIN_MINOR, Money, type MoneyJson } from './kernel/money.js';
export {
    type Page,
    type PageQuery,
    type PageRequest,
    pageRequestOf,
    toPage,
} from './kernel/pagination.js';
export { TransactionRunner } from './kernel/transaction-runner.js';
export type { AccountRepository } from './ports/account.repository.js';
export type { BalanceReader } from './ports/balance.reader.js';
