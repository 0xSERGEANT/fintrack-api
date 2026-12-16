/**
 * How NestJS builds `AccountsService`: the use cases are in `@fintrack/accounts`
 * (packages/accounts/src/accounts.service.ts), which knows no container, so the application passes
 * its ports to the factory here (ADR 0015).
 */
import type { FactoryProvider } from '@nestjs/common';
import {
    type AccountRepository,
    AccountsService,
    type BalanceReader,
    createAccountsService,
    TransactionRunner,
} from '@fintrack/accounts';
import { ACCOUNT_REPOSITORY, BALANCE_READER } from './tokens.js';

export const accountsServiceProvider: FactoryProvider<AccountsService> = {
    provide: AccountsService,
    inject: [ACCOUNT_REPOSITORY, BALANCE_READER, TransactionRunner],
    useFactory: (accounts: AccountRepository, balances: BalanceReader, runner: TransactionRunner) =>
        createAccountsService({ accounts, balances, runner }),
};
