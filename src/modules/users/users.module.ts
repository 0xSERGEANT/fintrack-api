import { Module } from '@nestjs/common';
import { Argon2PasswordHasher } from './adapters/argon2/argon2-password-hasher.js';
import { MemoryUserRepository } from './adapters/memory/memory-user.repository.js';
import { UsersController } from './http/users.controller.js';
import { PASSWORD_HASHER } from './ports/password-hasher.js';
import { USER_REPOSITORY } from './ports/user.repository.js';
import { UsersService } from './users.service.js';

@Module({
    controllers: [UsersController],
    providers: [
        UsersService,
        { provide: USER_REPOSITORY, useClass: MemoryUserRepository },
        { provide: PASSWORD_HASHER, useClass: Argon2PasswordHasher },
    ],
    exports: [UsersService],
})
export class UsersModule {}
