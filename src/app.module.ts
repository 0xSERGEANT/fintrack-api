import { type DynamicModule, Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import {
    type AppConfig,
    ConfigModule,
    loggingModule,
    ProblemDetailsFilter,
} from './common/index.js';
import { HealthModule } from './health/index.js';

@Module({})
export class AppModule {
    static register(config: AppConfig): DynamicModule {
        return {
            module: AppModule,
            imports: [ConfigModule.forRoot(config), loggingModule(config), HealthModule],
            providers: [{ provide: APP_FILTER, useClass: ProblemDetailsFilter }],
        };
    }
}
