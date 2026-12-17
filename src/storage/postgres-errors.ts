import { UnavailableError } from '../common/index.js';

/** What `Retry-After` tells a client that got a 503 (docs/#2/spec.md). */
const RETRY_AFTER_SECONDS = 5;

/** SQLSTATE of a serialization failure and of a deadlock: the only failures worth a retry. */
const RETRYABLE_CODES = new Set(['40001', '40P01', 'P2034']);

/**
 * Codes of a database that cannot serve the request now: Prisma's connection, pool and transaction-start codes, the
 * SQLSTATE of a statement timeout (57014), of a server that shuts down or does not accept
 * connections (57P01-57P03, 53300), and the errno of a network that does not answer.
 */
const UNAVAILABLE_CODES = new Set([
    'P1001',
    'P1002',
    'P1008',
    'P1017',
    'P2024',
    'P2028',
    '57014',
    '57P01',
    '57P02',
    '57P03',
    '53300',
    'ECONNREFUSED',
    'ECONNRESET',
    'ETIMEDOUT',
    'EPIPE',
    'ENETUNREACH',
    'EHOSTUNREACH',
    'ENOTFOUND',
    'EAI_AGAIN',
]);

/** The `kind` of a driver adapter error that means the connection, not the statement, failed. */
const UNAVAILABLE_KINDS = new Set([
    'DatabaseNotReachable',
    'ConnectionClosed',
    'TooManyConnections',
    'SocketTimeout',
]);

/** The pool of `pg` raises plain errors, without a code, for a lost or slow connection. */
const UNAVAILABLE_MESSAGE =
    /connection terminated|timeout exceeded when trying to connect|query read timeout|can't reach database server/i;

const CONNECTION_EXCEPTION = /^08[0-9A-Z]{3}$/;
const MAX_DEPTH = 6;

/**
 * Every object that describes the failure. A Prisma failure has several shapes (ADR 0010): the
 * error itself, its `cause`, and the driver error that its `meta` carries.
 */
function describing(error: unknown, depth = 0): Record<string, unknown>[] {
    if (typeof error !== 'object' || error === null || depth > MAX_DEPTH) {
        return [];
    }
    const fields = error as Record<string, unknown>;
    const meta = fields.meta as Record<string, unknown> | undefined;
    return [
        fields,
        ...describing(fields.cause, depth + 1),
        ...describing(meta, depth + 1),
        ...describing(meta?.driverAdapterError, depth + 1),
    ];
}

const codesOf = (parts: Record<string, unknown>[]): string[] =>
    parts.flatMap((part) =>
        [part.originalCode, part.code].filter((code): code is string => typeof code === 'string'),
    );

/** Whether the error is a serialization failure or a deadlock, so the transaction can be run again. */
export function isRetryable(error: unknown): boolean {
    const parts = describing(error);
    return (
        codesOf(parts).some((code) => RETRYABLE_CODES.has(code)) ||
        parts.some((part) => part.kind === 'TransactionWriteConflict')
    );
}

function isUnavailable(error: unknown): boolean {
    const parts = describing(error);
    return (
        codesOf(parts).some(
            (code) => UNAVAILABLE_CODES.has(code) || CONNECTION_EXCEPTION.test(code),
        ) ||
        parts.some(
            (part) =>
                (typeof part.kind === 'string' && UNAVAILABLE_KINDS.has(part.kind)) ||
                (typeof part.message === 'string' &&
                    typeof part.code !== 'string' &&
                    UNAVAILABLE_MESSAGE.test(part.message)),
        )
    );
}

/** A failure of the storage that has no answer of its own: 500, with nothing of the query in it. */
class StorageError extends Error {
    override readonly name = 'StorageError';
}

/** Prisma's and the driver's errors; their messages quote the SQL and the arguments. */
function isStorageFailure(error: unknown): boolean {
    return describing(error).some(
        (part) =>
            typeof part.name === 'string' &&
            /^(PrismaClient|DriverAdapterError|DatabaseError$)/.test(part.name),
    );
}

/** 503 for a change that other requests kept from being made. */
export function writeConflict(): UnavailableError {
    return new UnavailableError(
        'write_conflict',
        'The change conflicted with other requests, try again',
        RETRY_AFTER_SECONDS,
    );
}

/**
 * The one place where what the storage raises becomes what the application answers (T2-AC-6):
 * - a conflict that is still there after the last attempt, and a database that cannot be reached
 *   or does not answer in time: `UnavailableError`, which is 503 with `Retry-After`;
 * - any other failure of Prisma or of the driver: a `StorageError` with the code and without the
 *   message, which quotes the SQL;
 * - everything else (a domain error, a bug): returned as it is.
 */
export function mapStorageError(error: unknown): unknown {
    if (error instanceof UnavailableError) {
        return error;
    }
    if (isRetryable(error)) {
        return writeConflict();
    }
    if (isUnavailable(error)) {
        return new UnavailableError(
            'database_unavailable',
            'The database does not answer, try again',
            RETRY_AFTER_SECONDS,
        );
    }
    if (isStorageFailure(error)) {
        const [code] = codesOf(describing(error));
        return new StorageError(`The database failed${code === undefined ? '' : ` (${code})`}`);
    }
    return error;
}

/** What a log line names a failure by: its code, or its class. Never its message, which quotes the SQL. */
export function storageErrorCode(error: unknown): string {
    const [code] = codesOf(describing(error));
    return code ?? (error instanceof Error ? error.name : 'unknown');
}
