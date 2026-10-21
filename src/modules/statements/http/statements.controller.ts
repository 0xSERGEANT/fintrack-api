import { Controller, Get, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { notImplemented, SpecifiedNotImplemented } from '../../../common/index.js';
import { StatementQueryDto } from './statements.dto.js';

@ApiTags('statements')
@SpecifiedNotImplemented()
@Controller('statements')
export class StatementsController {
    /** Opening balance, the movements of the period and the closing balance of one account. */
    @Get()
    statement(@Query() _query: StatementQueryDto): never {
        notImplemented();
    }
}
