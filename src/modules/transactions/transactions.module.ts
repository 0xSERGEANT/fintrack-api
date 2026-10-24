import { Module } from '@nestjs/common';
import { AccountsModule } from '../accounts/index.js';
import { CategoriesModule } from '../categories/index.js';
import { TransactionsController } from './http/transactions.controller.js';
import { TransactionsService } from './transactions.service.js';

@Module({
    imports: [AccountsModule, CategoriesModule],
    controllers: [TransactionsController],
    providers: [TransactionsService],
})
export class TransactionsModule {}
