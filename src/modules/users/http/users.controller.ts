import { Controller, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { notImplemented, SpecifiedNotImplemented } from '../../../common/index.js';

@ApiTags('users')
@SpecifiedNotImplemented()
@Controller('users')
export class UsersController {
    /** The signed-in user's profile. */
    @Get('me')
    me(): never {
        notImplemented();
    }
}
