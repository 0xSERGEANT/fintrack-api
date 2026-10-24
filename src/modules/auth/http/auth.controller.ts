import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { notImplemented, SpecifiedNotImplemented } from '../../../common/index.js';
import { LoginDto } from './auth.dto.js';

@ApiTags('auth')
@SpecifiedNotImplemented()
@Controller('auth')
export class AuthController {
    /** Exchanges the user's credentials for an access token. */
    @Post('login')
    @HttpCode(HttpStatus.OK)
    login(@Body() _body: LoginDto): never {
        notImplemented();
    }
}
