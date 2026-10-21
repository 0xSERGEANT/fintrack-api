import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { notImplemented, SpecifiedNotImplemented } from '../../../common/index.js';
import { AccountIdParamsDto, CreateAccountDto } from './accounts.dto.js';

@ApiTags('accounts')
@SpecifiedNotImplemented()
@Controller('accounts')
export class AccountsController {
    /** Accounts with their balances. */
    @Get()
    list(): never {
        notImplemented();
    }

    @Post()
    create(@Body() _body: CreateAccountDto): never {
        notImplemented();
    }

    /** Archives an account whose balance is zero; its history stays. */
    @Post(':id/archive')
    @HttpCode(HttpStatus.NO_CONTENT)
    archive(@Param() _params: AccountIdParamsDto): never {
        notImplemented();
    }
}
