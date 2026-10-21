import { type DynamicModule, Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import {
    type AppConfig,
    ConfigModule,
    loggingModule,
    ProblemDetailsFilter,
    THROTTLER_GUARD,
    throttlingModule,
    ZOD_VALIDATION_PIPE,
} from './common/index.js';
import { HealthModule } from './health/index.js';
import { AccountsModule } from './modules/accounts/index.js';
import { AuthModule } from './modules/auth/index.js';
import { CategoriesModule } from './modules/categories/index.js';
import { UsersModule } from './modules/users/index.js';

@Module({})
export class AppModule {
    static register(config: AppConfig): DynamicModule {
        return {
            module: AppModule,
            imports: [
                ConfigModule.forRoot(config),
                loggingModule(config),
                throttlingModule(config),
                HealthModule,
                AuthModule,
                UsersModule,
                AccountsModule,
                CategoriesModule,
            ],
            providers: [
                { provide: APP_FILTER, useClass: ProblemDetailsFilter },
                THROTTLER_GUARD,
                ZOD_VALIDATION_PIPE,
            ],
        };
    }
}
