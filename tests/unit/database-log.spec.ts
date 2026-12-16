import { Logger } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ConflictError } from '../../src/common/domain/index.js';
import { logged, operationName, TRANSACTION } from '../../src/storage/database-log.js';
import { storageErrorCode } from '../../src/storage/postgres-errors.js';

describe('T2-AC-9 the log line of a database operation', () => {
    const log = vi.fn();
    const warn = vi.fn();

    beforeEach(() => {
        Logger.overrideLogger({ log, warn, error: vi.fn() });
    });

    afterEach(() => {
        Logger.overrideLogger(false);
        vi.clearAllMocks();
    });

    it.each([
        ['the rows of a list', [{}, {}], 2],
        ['one row', { id: '1' }, 1],
        ['no row', null, 0],
        ['a count of changed rows', { count: 3 }, 3],
        ['a row with a column named count', { count: 'three' }, 1],
    ])('tells %s', async (_case, result, rows) => {
        await expect(logged('Account.find', () => Promise.resolve(result))).resolves.toBe(result);

        expect(log).toHaveBeenCalledExactlyOnceWith(
            {
                msg: 'Account.find: ok',
                operation: 'Account.find',
                outcome: 'ok',
                rows,
                durationMs: expect.any(Number) as number,
            },
            'Database',
        );
        expect(warn).not.toHaveBeenCalled();
    });

    it('tells the code of a failure, not its message, and passes the failure on', async () => {
        const failure = Object.assign(new Error('SELECT secret'), { code: 'P2002' });

        await expect(logged('Account.create', () => Promise.reject(failure))).rejects.toBe(failure);

        expect(warn).toHaveBeenCalledExactlyOnceWith(
            {
                msg: 'Account.create: failed (P2002)',
                operation: 'Account.create',
                outcome: 'failed',
                code: 'P2002',
                durationMs: expect.any(Number) as number,
            },
            'Database',
        );
        expect(log).not.toHaveBeenCalled();
    });

    it('tells whether a transaction was committed or rolled back, and why', async () => {
        const refused = new ConflictError('account_archived', 'archived');

        await logged('transaction', () => Promise.resolve([1]), TRANSACTION);
        await logged('transaction', () => Promise.reject(refused), TRANSACTION).catch(() => null);

        expect(log.mock.calls[0]?.[0]).toMatchObject({ msg: 'transaction: committed' });
        expect(log.mock.calls[0]?.[0]).not.toHaveProperty('rows');
        expect(warn.mock.calls[0]?.[0]).toMatchObject({
            msg: 'transaction: rolled back (account_archived)',
        });
    });

    it.each([
        ['Account', 'findFirst', { where: { id: 'secret' } }, 'Account.findFirst'],
        [undefined, '$queryRaw', { sql: 'SELECT 1 FROM accounts a' }, '$queryRaw accounts'],
        [undefined, '$queryRaw', { sql: 'SELECT 1' }, '$queryRaw'],
        [undefined, '$queryRaw', undefined, '$queryRaw'],
    ])('names %s %s without its SQL or arguments', (model, operation, args, name) => {
        expect(operationName(model, operation, args)).toBe(name);
    });

    it.each([
        ['the code of the driver', { cause: { originalCode: '40001' } }, '40001'],
        ['the class of an error without a code', new TypeError('a bug'), 'TypeError'],
        ['nothing that is known', 'a string', 'unknown'],
    ])('names a failure by %s', (_case, error, code) => {
        expect(storageErrorCode(error)).toBe(code);
    });
});
