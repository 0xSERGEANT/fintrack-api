import { AsyncLocalStorage } from 'node:async_hooks';
import { Injectable } from '@nestjs/common';
import { TransactionRunner } from '../common/index.js';

/**
 * The transaction runner of the memory adapters. There is no rollback, so it keeps the one rule
 * that matters: a use case runs alone, checks and writes together, as a serialized transaction
 * would (ADR 0010). A use case that runs another one inside itself is not queued behind itself.
 */
@Injectable()
export class MemoryTransactionRunner extends TransactionRunner {
    private tail: Promise<unknown> = Promise.resolve();
    private readonly inside = new AsyncLocalStorage<true>();

    run<T>(work: () => Promise<T>): Promise<T> {
        if (this.inside.getStore() === true) {
            return work();
        }
        const result = this.tail.then(() => this.inside.run(true, work));
        // The queue continues after a failed use case; the caller still sees the failure.
        this.tail = result.catch(() => undefined);
        return result;
    }
}
