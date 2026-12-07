import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUserId } from '../../../common/index.js';
import type { StatementView } from '../domain/statement.js';
import { StatementsService } from '../statements.service.js';
import { StatementQueryDto } from './statements.dto.js';

@ApiTags('statements')
@ApiBearerAuth()
@Controller('statements')
export class StatementsController {
    constructor(private readonly statements: StatementsService) {}

    /** Opening balance, the movements of the period and the closing balance of one account. */
    @Get()
    statement(
        @CurrentUserId() userId: string,
        @Query() query: StatementQueryDto,
    ): Promise<StatementView> {
        return this.statements.statement(userId, query);
    }
}
