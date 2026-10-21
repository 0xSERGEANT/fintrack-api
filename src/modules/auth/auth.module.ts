import { Module } from '@nestjs/common';
import { UsersModule } from '../users/index.js';
import { AuthService } from './auth.service.js';
import { AuthController } from './http/auth.controller.js';

@Module({
    imports: [UsersModule],
    controllers: [AuthController],
    providers: [AuthService],
})
export class AuthModule {}
