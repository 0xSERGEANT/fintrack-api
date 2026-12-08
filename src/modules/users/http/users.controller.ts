import { Controller, Get } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUserId } from '../../../common/index.js';
import type { UserView } from '../domain/user.js';
import { UsersService } from '../users.service.js';

@ApiTags('users')
@ApiBearerAuth()
@Controller('users')
export class UsersController {
    constructor(private readonly users: UsersService) {}

    /** The signed-in user's profile. */
    @Get('me')
    me(@CurrentUserId() userId: string): Promise<UserView> {
        return this.users.view(userId);
    }
}
