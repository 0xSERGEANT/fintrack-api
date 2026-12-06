import { Global, Module } from '@nestjs/common';

/**
 * The data layer shared by the module adapters (docs/#2/spec.md, "Adapters and boundaries"): the
 * in-memory database, and later the database client. Global, so an adapter injects what it needs
 * without importing another domain module (B9).
 */
@Global()
@Module({})
export class StorageModule {}
