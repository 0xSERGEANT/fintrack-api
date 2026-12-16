import { Module } from '@nestjs/common';
import {
    type AccountRepository,
    AccountsService,
    type BalanceReader,
    createAccountsService,
    TransactionRunner,
} from '@fintrack/accounts';
import { provideAdapter } from '../../common/index.js';
import { MemoryAccountRepository } from './adapters/memory/memory-account.repository.js';
import { MemoryBalanceReader } from './adapters/memory/memory-balance.reader.js';
import { PostgresAccountRepository } from './adapters/postgres/postgres-account.repository.js';
import { PostgresBalanceReader } from './adapters/postgres/postgres-balance.reader.js';
import { AccountsController } from './http/accounts.controller.js';
import { ACCOUNT_REPOSITORY, BALANCE_READER } from './tokens.js';

@Module({
    controllers: [AccountsController],
    providers: [
        {
            provide: AccountsService,
            inject: [ACCOUNT_REPOSITORY, BALANCE_READER, TransactionRunner],
            useFactory: (
                accounts: AccountRepository,
                balances: BalanceReader,
                runner: TransactionRunner,
            ) => createAccountsService({ accounts, balances, runner }),
        },
        provideAdapter(ACCOUNT_REPOSITORY, {
            memory: MemoryAccountRepository,
            postgres: PostgresAccountRepository,
        }),
        provideAdapter(BALANCE_READER, {
            memory: MemoryBalanceReader,
            postgres: PostgresBalanceReader,
        }),
    ],
    exports: [AccountsService],
})
export class AccountsModule {}
