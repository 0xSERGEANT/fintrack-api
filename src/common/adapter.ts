import { type FactoryProvider, type Type } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { APP_CONFIG, type AppConfig } from './config/config.js';

/**
 * Binds a port to the adapter of the configured storage (docs/#2/spec.md, "Adapters and
 * boundaries"). Only the chosen adapter is created, so the memory run never builds a Prisma
 * client and the postgres run never builds the in-memory database. A module lists both adapters
 * here, in its own `<name>.module.ts` (B8).
 */
export function provideAdapter(
    token: symbol,
    adapters: Readonly<Record<AppConfig['storage'], Type<unknown>>>,
): FactoryProvider {
    return {
        provide: token,
        inject: [ModuleRef, APP_CONFIG],
        useFactory: (moduleRef: ModuleRef, config: AppConfig) =>
            moduleRef.create(adapters[config.storage]),
    };
}
