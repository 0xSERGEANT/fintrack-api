import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { APP_CONFIG, type AppConfig } from '../../common/index.js';
import { UsersModule } from '../users/index.js';
import { JwtTokenSigner } from './adapters/jwt/jwt-token-signer.js';
import { AuthService } from './auth.service.js';
import { AuthController } from './http/auth.controller.js';
import { JwtAuthGuard } from './http/jwt-auth.guard.js';
import { TOKEN_SIGNER } from './ports/token-signer.js';

@Module({
    imports: [UsersModule],
    controllers: [AuthController],
    providers: [
        AuthService,
        {
            provide: TOKEN_SIGNER,
            useFactory: (config: AppConfig) =>
                new JwtTokenSigner(config.jwt.secret, config.jwt.ttlSeconds),
            inject: [APP_CONFIG],
        },
        { provide: APP_GUARD, useClass: JwtAuthGuard },
    ],
})
export class AuthModule {}
