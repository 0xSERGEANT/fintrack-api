import { type DynamicModule, Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import {
    type AppConfig,
    configModule,
    loggingModule,
    ProblemDetailsFilter,
    THROTTLER_GUARD,
    throttlingModule,
    ZOD_VALIDATION_PIPE,
} from './common/index.js';
import { HealthModule } from './health/index.js';
import { AccountsModule } from './modules/accounts/index.js';
import { AuthModule } from './modules/auth/index.js';
import { BudgetsModule } from './modules/budgets/index.js';
import { CategoriesModule } from './modules/categories/index.js';
import { StatementsModule } from './modules/statements/index.js';
import { TransactionsModule } from './modules/transactions/index.js';
import { TransfersModule } from './modules/transfers/index.js';
import { UsersModule } from './modules/users/index.js';
import { StorageModule } from './storage/index.js';

@Module({})
export class AppModule {
    static register(config: AppConfig): DynamicModule {
        return {
            module: AppModule,
            imports: [
                configModule(config),
                loggingModule(config),
                throttlingModule(config),
                StorageModule.register(config),
                HealthModule,
                AuthModule,
                UsersModule,
                AccountsModule,
                CategoriesModule,
                TransactionsModule,
                TransfersModule,
                BudgetsModule,
                StatementsModule,
            ],
            providers: [
                { provide: APP_FILTER, useClass: ProblemDetailsFilter },
                THROTTLER_GUARD,
                ZOD_VALIDATION_PIPE,
            ],
        };
    }
}
