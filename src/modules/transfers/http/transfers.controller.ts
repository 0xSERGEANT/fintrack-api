import { Body, Controller, Get, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { notImplemented, SpecifiedNotImplemented } from '../../../common/index.js';
import { CreateTransferDto } from './transfers.dto.js';

@ApiTags('transfers')
@SpecifiedNotImplemented()
@Controller('transfers')
export class TransfersController {
    @Get()
    list(): never {
        notImplemented();
    }

    /** Moves money between two different own accounts in one currency. */
    @Post()
    create(@Body() _body: CreateTransferDto): never {
        notImplemented();
    }
}
