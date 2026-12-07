import { UnavailableError } from '../common/index.js';

/** What `Retry-After` tells a client that got a 503 (docs/#2/spec.md). */
const RETRY_AFTER_SECONDS = 5;

/** SQLSTATE of a serialization failure and of a deadlock: the only failures worth a retry. */
const RETRYABLE_SQLSTATE = new Set(['40001', '40P01']);

/** Prisma's own code for a transaction that lost a write conflict. */
const RETRYABLE_PRISMA_CODE = 'P2034';

const MAX_DEPTH = 6;

function isRetryableAt(error: unknown, depth: number): boolean {
    if (typeof error !== 'object' || error === null || depth > MAX_DEPTH) {
        return false;
    }
    const fields = error as Record<string, unknown>;
    const sqlstate = fields.originalCode ?? fields.code;
    if (
        (typeof sqlstate === 'string' &&
            (RETRYABLE_SQLSTATE.has(sqlstate) || sqlstate === RETRYABLE_PRISMA_CODE)) ||
        fields.kind === 'TransactionWriteConflict'
    ) {
        return true;
    }
    // A conflict arrives in two shapes (ADR 0010): a DriverAdapterError whose `cause` has the
    // kind, and a known request error whose `meta` carries the driver error.
    const meta = fields.meta as Record<string, unknown> | undefined;
    return (
        isRetryableAt(fields.cause, depth + 1) ||
        isRetryableAt(meta, depth + 1) ||
        isRetryableAt(meta?.driverAdapterError, depth + 1)
    );
}

/** Whether the error is a serialization failure or a deadlock, so the transaction can be run again. */
export function isRetryable(error: unknown): boolean {
    return isRetryableAt(error, 0);
}

/**
 * The one place where what the storage raises becomes what the application answers. A conflict
 * that is still there after the last attempt is 503, never 500; anything else is returned as it is
 * (a domain error passes through untouched).
 */
export function mapStorageError(error: unknown): unknown {
    return isRetryable(error)
        ? new UnavailableError(
              'write_conflict',
              'The change conflicted with other requests, try again',
              RETRY_AFTER_SECONDS,
          )
        : error;
}
