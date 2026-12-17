import { setTimeout as sleep } from 'node:timers/promises';
import { Injectable } from '@nestjs/common';
import { TransactionRunner, Turns, UnavailableError } from '../common/index.js';
import { isRetryable, mapStorageError, writeConflict } from './postgres-errors.js';
import { PrismaService } from './prisma.service.js';

/** The attempts a use case gets, and the pause between them (docs/#2/spec.md, ADR 0010). */
export const MAX_ATTEMPTS = 5;
const BACKOFF_MS = 50;
/** The longest wait for other work on the same account; then 503, as after the last attempt. */
const PATIENCE = { ms: 2_000, error: writeConflict };

/**
 * The transaction runner of the postgres adapters: every use case is one SERIALIZABLE
 * transaction. When PostgreSQL aborts it with a serialization failure or a deadlock, the whole
 * function runs again in a new transaction, so it must have no effect outside the database. A
 * conflict of the last attempt is 503 (`mapStorageError`); any other failure goes to the caller
 * untouched. A use case that runs another one inside itself joins the open transaction.
 *
 * Two transactions that change one balance always conflict, so this process runs them one after
 * another instead of letting them fail and repeat (ADR 0019). Work that waited while the database
 * stopped answering gets the same 503 at once. Another instance does not see this queue: between
 * instances the conflict and the retry remain.
 */
// Coverage would count the compiler's `typeof PrismaService` guard of the decorator metadata as a
// branch of ours; its other arm needs a circular import. Only the decorator line is ignored.
/* v8 ignore start */
@Injectable()
/* v8 ignore stop */
export class PostgresTransactionRunner extends TransactionRunner {
    private readonly turns = new Turns();
    /** The last time the database did not answer. */
    private outage: { readonly at: number; readonly error: UnavailableError } | undefined;

    constructor(private readonly prisma: PrismaService) {
        super();
    }

    run<T>(work: () => Promise<T>, accounts: readonly string[] = []): Promise<T> {
        if (this.prisma.inTransaction) {
            return work();
        }
        if (accounts.length === 0) {
            return this.attempt(work);
        }
        const asked = performance.now();
        return this.turns.take(
            accounts,
            () => {
                if (this.outage !== undefined && this.outage.at > asked) {
                    throw this.outage.error;
                }
                return this.attempt(work);
            },
            PATIENCE,
        );
    }

    private async attempt<T>(work: () => Promise<T>): Promise<T> {
        for (let attempt = 1; ; attempt += 1) {
            try {
                return await this.prisma.transaction(work);
            } catch (error) {
                if (attempt >= MAX_ATTEMPTS || !isRetryable(error)) {
                    const mapped = mapStorageError(error);
                    if (mapped instanceof UnavailableError && !isRetryable(error)) {
                        this.outage = { at: performance.now(), error: mapped };
                    }
                    throw mapped;
                }
                // The pause doubles with each attempt, and its jitter keeps parallel losers from
                // colliding again in step: a burst of writers thins out instead of starving.
                const pause = BACKOFF_MS * 2 ** (attempt - 1);
                await sleep(pause + Math.floor(Math.random() * pause));
            }
        }
    }
}
