import { Module } from '@nestjs/common';
import { provideAdapter } from '../../common/index.js';
import { AccountsService } from './accounts.service.js';
import { MemoryAccountRepository } from './adapters/memory/memory-account.repository.js';
import { MemoryBalanceReader } from './adapters/memory/memory-balance.reader.js';
import { PostgresAccountRepository } from './adapters/postgres/postgres-account.repository.js';
import { PostgresBalanceReader } from './adapters/postgres/postgres-balance.reader.js';
import { AccountsController } from './http/accounts.controller.js';
import { ACCOUNT_REPOSITORY } from './ports/account.repository.js';
import { BALANCE_READER } from './ports/balance.reader.js';

@Module({
    controllers: [AccountsController],
    providers: [
        AccountsService,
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
