import { Body, Controller, Get, Post, Query, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiTags } from '@nestjs/swagger';
import type { FastifyReply } from 'fastify';
import { CurrentUserId, IdempotencyKey, type Page, respond } from '../../../common/index.js';
import type { TransferView } from '../domain/transfer.js';
import { TransfersService } from '../transfers.service.js';
import { CreateTransferDto, ListTransfersQueryDto } from './transfers.dto.js';

@ApiTags('transfers')
@ApiBearerAuth()
@Controller('transfers')
export class TransfersController {
    constructor(private readonly transfers: TransfersService) {}

    /** The user's transfers, newest first, a page at a time. */
    @Get()
    list(
        @CurrentUserId() userId: string,
        @Query() query: ListTransfersQueryDto,
    ): Promise<Page<TransferView>> {
        return this.transfers.list(userId, query);
    }

    /** Moves money between two different own accounts in one currency. */
    @Post()
    @ApiHeader({
        name: 'Idempotency-Key',
        required: false,
        description: 'Repeating the request with the same key and body returns the first answer.',
    })
    async create(
        @CurrentUserId() userId: string,
        @Body() body: CreateTransferDto,
        @IdempotencyKey() idempotencyKey: string | undefined,
        @Res({ passthrough: true }) reply: FastifyReply,
    ): Promise<TransferView> {
        return respond(reply, await this.transfers.create(userId, body, idempotencyKey));
    }
}
