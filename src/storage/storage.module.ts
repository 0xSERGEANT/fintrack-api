import { Global, Module } from '@nestjs/common';
import { IdempotencyStore, TransactionRunner } from '../common/index.js';
import { MemoryDatabase } from './memory-database.js';
import { MemoryIdempotencyStore } from './memory-idempotency-store.js';
import { MemoryTransactionRunner } from './memory-transaction-runner.js';

/**
 * The data layer shared by the module adapters (docs/#2/spec.md, "Adapters and boundaries"): the
 * in-memory database, its transaction runner and the idempotency keys. Global, so an adapter injects what it needs
 * without importing another domain module (B9).
 */
@Global()
@Module({
    providers: [
        MemoryDatabase,
        { provide: TransactionRunner, useClass: MemoryTransactionRunner },
        { provide: IdempotencyStore, useClass: MemoryIdempotencyStore },
    ],
    exports: [MemoryDatabase, TransactionRunner, IdempotencyStore],
})
export class StorageModule {}
