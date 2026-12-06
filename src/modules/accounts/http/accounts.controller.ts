import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUserId, type Page } from '../../../common/index.js';
import { AccountsService } from '../accounts.service.js';
import type { AccountView } from '../domain/account.js';
import { AccountIdParamsDto, CreateAccountDto, ListAccountsQueryDto } from './accounts.dto.js';

@ApiTags('accounts')
@ApiBearerAuth()
@Controller('accounts')
export class AccountsController {
    constructor(private readonly accounts: AccountsService) {}

    /** The user's accounts with their balances, a page at a time. */
    @Get()
    list(
        @CurrentUserId() userId: string,
        @Query() query: ListAccountsQueryDto,
    ): Promise<Page<AccountView>> {
        return this.accounts.list(userId, query);
    }

    @Post()
    create(@CurrentUserId() userId: string, @Body() body: CreateAccountDto): Promise<AccountView> {
        return this.accounts.create(userId, body);
    }

    /** Archives an account whose balance is zero; its history stays. Repeating it is 204 too. */
    @Post(':id/archive')
    @HttpCode(HttpStatus.NO_CONTENT)
    archive(@CurrentUserId() userId: string, @Param() params: AccountIdParamsDto): Promise<void> {
        return this.accounts.archive(userId, params.id);
    }
}
