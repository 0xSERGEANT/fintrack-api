import { Module } from '@nestjs/common';
import { AccountsService } from '@fintrack/accounts';
import { provideAdapter } from '../../common/index.js';
import { accountsServiceProvider } from './accounts.service.js';
import { MemoryAccountRepository } from './adapters/memory/memory-account.repository.js';
import { MemoryBalanceReader } from './adapters/memory/memory-balance.reader.js';
import { PostgresAccountRepository } from './adapters/postgres/postgres-account.repository.js';
import { PostgresBalanceReader } from './adapters/postgres/postgres-balance.reader.js';
import { AccountsController } from './http/accounts.controller.js';
import { ACCOUNT_REPOSITORY, BALANCE_READER } from './tokens.js';

@Module({
    controllers: [AccountsController],
    providers: [
        accountsServiceProvider,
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
