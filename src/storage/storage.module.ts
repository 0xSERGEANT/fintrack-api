import { Global, Module } from '@nestjs/common';
import { TransactionRunner } from '../common/index.js';
import { MemoryDatabase } from './memory-database.js';
import { MemoryTransactionRunner } from './memory-transaction-runner.js';

/**
 * The data layer shared by the module adapters (docs/#2/spec.md, "Adapters and boundaries"): the
 * in-memory database and its transaction runner. Global, so an adapter injects what it needs
 * without importing another domain module (B9).
 */
@Global()
@Module({
    providers: [MemoryDatabase, { provide: TransactionRunner, useClass: MemoryTransactionRunner }],
    exports: [MemoryDatabase, TransactionRunner],
})
export class StorageModule {}
