import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { notImplemented, SpecifiedNotImplemented } from '../../../common/index.js';
import { ListTransactionsQueryDto, RecordTransactionDto } from './transactions.dto.js';

@ApiTags('transactions')
@SpecifiedNotImplemented()
@Controller('transactions')
export class TransactionsController {
    @Get()
    list(@Query() _query: ListTransactionsQueryDto): never {
        notImplemented();
    }

    /** Records income or an expense; the category decides which. */
    @Post()
    record(@Body() _body: RecordTransactionDto): never {
        notImplemented();
    }
}
