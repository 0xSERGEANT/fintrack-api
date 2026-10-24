import { Module } from '@nestjs/common';
import { BudgetsService } from './budgets.service.js';
import { BudgetsController } from './http/budgets.controller.js';

@Module({
    controllers: [BudgetsController],
    providers: [BudgetsService],
})
export class BudgetsModule {}
