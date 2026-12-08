import { setTimeout as sleep } from 'node:timers/promises';
import { Injectable } from '@nestjs/common';
import { TransactionRunner } from '../common/index.js';
import { isRetryable, mapStorageError } from './postgres-errors.js';
import { PrismaService } from './prisma.service.js';

/** The attempts a use case gets, and the pause between them (docs/#2/spec.md, ADR 0010). */
export const MAX_ATTEMPTS = 5;
const BACKOFF_MS = 50;

/**
 * The transaction runner of the postgres adapters: every use case is one SERIALIZABLE
 * transaction. When PostgreSQL aborts it with a serialization failure or a deadlock, the whole
 * function runs again in a new transaction, so it must have no effect outside the database. A
 * conflict of the last attempt is 503 (`mapStorageError`); any other failure goes to the caller
 * untouched. A use case that runs
 * another one inside itself joins the open transaction.
 */
// Coverage would count the compiler's `typeof PrismaService` guard of the decorator metadata as a
// branch of ours; its other arm needs a circular import. Only the decorator line is ignored.
/* v8 ignore start */
@Injectable()
/* v8 ignore stop */
export class PostgresTransactionRunner extends TransactionRunner {
    constructor(private readonly prisma: PrismaService) {
        super();
    }

    async run<T>(work: () => Promise<T>): Promise<T> {
        if (this.prisma.inTransaction) {
            return work();
        }
        for (let attempt = 1; ; attempt += 1) {
            try {
                return await this.prisma.transaction(work);
            } catch (error) {
                if (attempt >= MAX_ATTEMPTS || !isRetryable(error)) {
                    throw mapStorageError(error);
                }
                // The pause doubles with each attempt, and its jitter keeps parallel losers from
                // colliding again in step: a burst of writers thins out instead of starving.
                const pause = BACKOFF_MS * 2 ** (attempt - 1);
                await sleep(pause + Math.floor(Math.random() * pause));
            }
        }
    }
}
