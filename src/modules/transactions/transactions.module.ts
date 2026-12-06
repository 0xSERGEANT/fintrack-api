import { Module } from '@nestjs/common';
import { AccountsModule } from '../accounts/index.js';
import { CategoriesModule } from '../categories/index.js';
import { MemoryTransactionRepository } from './adapters/memory/memory-transaction.repository.js';
import { TransactionsController } from './http/transactions.controller.js';
import { TRANSACTION_REPOSITORY } from './ports/transaction.repository.js';
import { TransactionsService } from './transactions.service.js';

@Module({
    imports: [AccountsModule, CategoriesModule],
    controllers: [TransactionsController],
    providers: [
        TransactionsService,
        { provide: TRANSACTION_REPOSITORY, useClass: MemoryTransactionRepository },
    ],
})
export class TransactionsModule {}
