import { Body, Controller, Get, Param, Put } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { notImplemented, SpecifiedNotImplemented } from '../../../common/index.js';
import { MonthParamsDto, SetBudgetDto } from './budgets.dto.js';

@ApiTags('budgets')
@SpecifiedNotImplemented()
@Controller('budgets')
export class BudgetsController {
    /** Sets the limit of an expense category for a month, replacing an earlier one. */
    @Put()
    set(@Body() _body: SetBudgetDto): never {
        notImplemented();
    }

    /** Each budget of the month with what was spent so far. */
    @Get(':month')
    usage(@Param() _params: MonthParamsDto): never {
        notImplemented();
    }
}
