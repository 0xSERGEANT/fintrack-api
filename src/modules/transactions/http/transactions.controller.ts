import { Body, Controller, Get, Post, Query, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiTags } from '@nestjs/swagger';
import type { FastifyReply } from 'fastify';
import { CurrentUserId, IdempotencyKey, type Page, respond } from '../../../common/index.js';
import type { TransactionView } from '../domain/transaction.js';
import { TransactionsService } from '../transactions.service.js';
import { ListTransactionsQueryDto, RecordTransactionDto } from './transactions.dto.js';

@ApiTags('transactions')
@ApiBearerAuth()
@Controller('transactions')
export class TransactionsController {
    constructor(private readonly transactions: TransactionsService) {}

    /** The user's transactions, newest first, a page at a time; optionally of one account. */
    @Get()
    list(
        @CurrentUserId() userId: string,
        @Query() query: ListTransactionsQueryDto,
    ): Promise<Page<TransactionView>> {
        return this.transactions.list(userId, query);
    }

    /** Records income or an expense; the category decides which. */
    @Post()
    @ApiHeader({
        name: 'Idempotency-Key',
        required: false,
        description: 'Repeating the request with the same key and body returns the first answer.',
    })
    async record(
        @CurrentUserId() userId: string,
        @Body() body: RecordTransactionDto,
        @IdempotencyKey() idempotencyKey: string | undefined,
        @Res({ passthrough: true }) reply: FastifyReply,
    ): Promise<TransactionView> {
        return respond(reply, await this.transactions.record(userId, body, idempotencyKey));
    }
}
