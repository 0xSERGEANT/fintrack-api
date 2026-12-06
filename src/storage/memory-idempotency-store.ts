import { Injectable } from '@nestjs/common';
import { ConflictError, type IdempotencyRecord, IdempotencyStore } from '../common/index.js';
import { MemoryDatabase } from './memory-database.js';

@Injectable()
export class MemoryIdempotencyStore extends IdempotencyStore {
    constructor(private readonly db: MemoryDatabase) {
        super();
    }

    find(key: string): Promise<IdempotencyRecord | null> {
        return Promise.resolve(this.db.idempotencyKeys.get(key) ?? null);
    }

    /** Fails on a known key, as the UNIQUE constraint does. */
    save(record: IdempotencyRecord): Promise<void> {
        if (this.db.idempotencyKeys.has(record.key)) {
            return Promise.reject(
                new ConflictError('idempotency_key_in_use', 'The Idempotency-Key is in use'),
            );
        }
        this.db.idempotencyKeys.set(record.key, record);
        return Promise.resolve();
    }
}
