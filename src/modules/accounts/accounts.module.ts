import { Module } from '@nestjs/common';
import { AccountsService } from './accounts.service.js';
import { MemoryAccountRepository } from './adapters/memory/memory-account.repository.js';
import { MemoryBalanceReader } from './adapters/memory/memory-balance.reader.js';
import { AccountsController } from './http/accounts.controller.js';
import { ACCOUNT_REPOSITORY } from './ports/account.repository.js';
import { BALANCE_READER } from './ports/balance.reader.js';

@Module({
    controllers: [AccountsController],
    providers: [
        AccountsService,
        { provide: ACCOUNT_REPOSITORY, useClass: MemoryAccountRepository },
        { provide: BALANCE_READER, useClass: MemoryBalanceReader },
    ],
    exports: [AccountsService],
})
export class AccountsModule {}
