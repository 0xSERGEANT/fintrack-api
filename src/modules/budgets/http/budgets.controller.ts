import { Body, Controller, Get, Param, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUserId, type Page } from '../../../common/index.js';
import { BudgetsService } from '../budgets.service.js';
import type { BudgetUsageView, BudgetView } from '../domain/budget.js';
import { BudgetUsageQueryDto, MonthParamsDto, SetBudgetDto } from './budgets.dto.js';

@ApiTags('budgets')
@ApiBearerAuth()
@Controller('budgets')
export class BudgetsController {
    constructor(private readonly budgets: BudgetsService) {}

    /** Sets the limit of an expense category for a month, replacing an earlier one. */
    @Put()
    set(@CurrentUserId() userId: string, @Body() body: SetBudgetDto): Promise<BudgetView> {
        return this.budgets.set(userId, body);
    }

    /** Each budget of the month with what was spent so far, a page at a time. */
    @Get(':month')
    usage(
        @CurrentUserId() userId: string,
        @Param() params: MonthParamsDto,
        @Query() query: BudgetUsageQueryDto,
    ): Promise<Page<BudgetUsageView>> {
        return this.budgets.usage(userId, params.month, query);
    }
}
