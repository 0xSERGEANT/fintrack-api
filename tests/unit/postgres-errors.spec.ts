import { describe, expect, it } from 'vitest';
import { NotFoundError, UnavailableError } from '../../src/common/domain/index.js';
import { isRetryable, mapStorageError } from '../../src/storage/postgres-errors.js';

const error = (fields: Record<string, unknown>, message = 'failed'): Error =>
    Object.assign(new Error(message), fields);

/** The places where Prisma and its driver adapter put what happened (ADR 0010). */
const WRAPPERS: [string, (inner: object) => unknown][] = [
    ['the error itself', (inner) => inner],
    ['its cause', (inner) => ({ cause: inner })],
    ['its meta', (inner) => ({ meta: inner })],
    ['the driver error of its meta', (inner) => ({ meta: { driverAdapterError: inner } })],
];

const unavailable = (code: string) =>
    expect.objectContaining({ code, retryAfterSeconds: 5 }) as UnavailableError;

describe('T3-AC-1 which database failures are retried', () => {
    it.each(['40001', '40P01', 'P2034'])('retries the code %s', (code) => {
        expect(isRetryable(error({ code }))).toBe(true);
        expect(isRetryable(error({ originalCode: code }))).toBe(true);
    });

    it.each(WRAPPERS)('finds a serialization failure in %s', (_where, wrap) => {
        expect(isRetryable(wrap({ kind: 'TransactionWriteConflict' }))).toBe(true);
        expect(isRetryable(wrap({ code: '40001' }))).toBe(true);
    });

    it.each([
        ['a unique violation', error({ code: '23505' })],
        ['a timeout', error({ code: '57014' })],
        ['a plain error', new Error('40001')],
        ['text', '40001'],
        ['nothing', null],
    ])('does not retry %s', (_case, failure) => {
        expect(isRetryable(failure)).toBe(false);
    });

    it('stops following causes after a few levels, so a cycle ends', () => {
        const cycle: Record<string, unknown> = {};
        cycle.cause = cycle;

        expect(isRetryable(cycle)).toBe(false);
    });
});

describe('T3-AC-1 what a database failure answers', () => {
    it('is unavailable after a conflict that is left', () => {
        expect(mapStorageError(error({ code: '40001' }))).toEqual(unavailable('write_conflict'));
    });

    it.each([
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
        '08006',
        '08P01',
        'ECONNREFUSED',
        'ECONNRESET',
        'ETIMEDOUT',
        'EPIPE',
        'ENETUNREACH',
        'EHOSTUNREACH',
        'ENOTFOUND',
        'EAI_AGAIN',
    ])('is unavailable for the code %s', (code) => {
        expect(mapStorageError(error({ code }))).toEqual(unavailable('database_unavailable'));
    });

    it.each(['DatabaseNotReachable', 'ConnectionClosed', 'TooManyConnections', 'SocketTimeout'])(
        'is unavailable for the driver kind %s',
        (kind) => {
            expect(mapStorageError({ cause: { kind } })).toEqual(
                unavailable('database_unavailable'),
            );
        },
    );

    it.each([
        'Connection terminated unexpectedly',
        'timeout exceeded when trying to connect',
        'Query read timeout',
        "Can't reach database server at db:5432",
    ])('is unavailable for the pool message "%s", which has no code', (message) => {
        expect(mapStorageError(new Error(message))).toEqual(unavailable('database_unavailable'));
    });

    it.each(['x08006', '08006x', '08'])('does not read %s as a connection exception', (code) => {
        const failure = error({ code });

        expect(mapStorageError(failure)).toBe(failure);
    });

    it('does not trust the message of an error that has a code of its own', () => {
        const failure = error({ code: '23505' }, 'Connection terminated');

        expect(mapStorageError(failure)).toBe(failure);
    });

    it.each(['PrismaClientKnownRequestError', 'DriverAdapterError', 'DatabaseError'])(
        'hides the message of a %s, which quotes the SQL, and keeps the code',
        (name) => {
            const mapped = mapStorageError(
                error({ name, code: '23505' }, 'INSERT INTO users failed'),
            );

            expect(mapped).toMatchObject({
                name: 'StorageError',
                message: 'The database failed (23505)',
            });
        },
    );

    it('names no code when a Prisma error has none', () => {
        expect(mapStorageError(error({ name: 'PrismaClientUnknownRequestError' }))).toMatchObject({
            message: 'The database failed',
        });
    });

    it.each([
        ['a domain error', new NotFoundError('account_not_found', 'no account')],
        ['an error already mapped', new UnavailableError('database_unavailable', 'down', 5)],
        ['a bug', new TypeError('x is not a function')],
        ['another database named alike', error({ name: 'MyDatabaseError' })],
    ])('hands on %s as it is', (_case, failure) => {
        expect(mapStorageError(failure)).toBe(failure);
    });
});

describe('T3-AC-6 odd shapes of a database failure', () => {
    it.each(WRAPPERS.slice(1))('ends a cycle through %s', (_where, wrap) => {
        const cycle: Record<string, unknown> = {};
        Object.assign(cycle, wrap(cycle) as object);

        expect(isRetryable(cycle)).toBe(false);
    });

    it('hides a Prisma error whose details name nothing', () => {
        const failure = error({ name: 'PrismaClientKnownRequestError', meta: { target: 'email' } });

        expect(mapStorageError(failure)).toMatchObject({ name: 'StorageError' });
    });
});
