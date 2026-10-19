import { type DynamicModule, Module } from '@nestjs/common';
import { type AppConfig, ConfigModule } from './common/index.js';
import { HealthModule } from './health/index.js';

@Module({})
export class AppModule {
    static register(config: AppConfig): DynamicModule {
        return {
            module: AppModule,
            imports: [ConfigModule.forRoot(config), HealthModule],
        };
    }
}
