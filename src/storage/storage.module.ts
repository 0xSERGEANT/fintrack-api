import { type DynamicModule, Global, Module } from '@nestjs/common';
import { type AppConfig, IdempotencyStore, TransactionRunner } from '../common/index.js';
import { MemoryDatabase } from './memory-database.js';
import { MemoryIdempotencyStore } from './memory-idempotency-store.js';
import { MemoryTransactionRunner } from './memory-transaction-runner.js';
import { PostgresIdempotencyStore } from './postgres-idempotency-store.js';
import { PostgresTransactionRunner } from './postgres-transaction-runner.js';
import { PrismaService } from './prisma.service.js';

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
        return {
            module: StorageModule,
            providers: postgres
                ? [
                      PrismaService,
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
