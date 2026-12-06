import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Public } from '../../../common/index.js';
import { AuthService } from '../auth.service.js';
import type { AccessTokenView } from '../domain/access-token.js';
import { LoginDto } from './auth.dto.js';

@ApiTags('auth')
@Public()
@Controller('auth')
export class AuthController {
    constructor(private readonly auth: AuthService) {}

    /** Exchanges the user's credentials for an access token. */
    @Post('login')
    @HttpCode(HttpStatus.OK)
    login(@Body() body: LoginDto): Promise<AccessTokenView> {
        return this.auth.login(body.email, body.password);
    }
}
