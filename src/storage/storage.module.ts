import { type DynamicModule, Global, Module, type Provider } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { type AppConfig, IdempotencyStore, TransactionRunner } from '../common/index.js';
import { MemoryDatabase } from './memory-database.js';
import { MemoryIdempotencyStore } from './memory-idempotency-store.js';
import { MemoryTransactionRunner } from './memory-transaction-runner.js';
import { PostgresIdempotencyStore } from './postgres-idempotency-store.js';
import { PostgresTransactionRunner } from './postgres-transaction-runner.js';
import { PrismaService } from './prisma.service.js';
import { SqlCounter, SqlCountInterceptor } from './sql-counter.js';
import { StorageErrorInterceptor } from './storage-error.interceptor.js';

@Global()
@Module({})
export class StorageModule {
    /**
     * The data layer shared by the module adapters (docs/#2/spec.md, "Adapters and boundaries"),
     * of the storage the configuration names. Global, so an adapter injects what it needs
     * without importing another domain module (B9). Memory: the in-memory database. Postgres: the
     * Prisma client; the application then does not even create the in-memory database.
     */
    static register(config: AppConfig): DynamicModule {
        const postgres = config.storage === 'postgres';
        // The count of SQL statements per request is a development and test tool (T2-AC-3).
        const counting: Provider[] =
            config.nodeEnv === 'production'
                ? []
                : [{ provide: APP_INTERCEPTOR, useClass: SqlCountInterceptor }];
        return {
            module: StorageModule,
            providers: postgres
                ? [
                      SqlCounter,
                      PrismaService,
                      { provide: APP_INTERCEPTOR, useClass: StorageErrorInterceptor },
                      ...counting,
                      { provide: TransactionRunner, useClass: PostgresTransactionRunner },
                      { provide: IdempotencyStore, useClass: PostgresIdempotencyStore },
                  ]
                : [
                      MemoryDatabase,
                      { provide: TransactionRunner, useClass: MemoryTransactionRunner },
                      { provide: IdempotencyStore, useClass: MemoryIdempotencyStore },
                  ],
            exports: postgres
                ? [PrismaService, TransactionRunner, IdempotencyStore]
                : [MemoryDatabase, TransactionRunner, IdempotencyStore],
        };
    }
}
