import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ConflictError } from '../../src/common/domain/index.js';
import {
    MAX_ATTEMPTS,
    PostgresTransactionRunner,
} from '../../src/storage/postgres-transaction-runner.js';
import type { PrismaService } from '../../src/storage/prisma.service.js';

const pauses = vi.hoisted((): number[] => []);
vi.mock('node:timers/promises', () => ({
    setTimeout: (ms: number): Promise<void> => {
        pauses.push(ms);
        return Promise.resolve();
    },
}));

const conflict = (): Error => Object.assign(new Error('write conflict'), { code: '40001' });

/** A Prisma service whose transactions fail with the given errors, one per attempt. */
function prisma(failures: Error[], inTransaction = false) {
    const opened = { count: 0 };
    const fake = {
        inTransaction,
        transaction: async <T>(work: () => Promise<T>): Promise<T> => {
            opened.count += 1;
            const failure = failures.shift();
            const result = await work();
            if (failure !== undefined) {
                throw failure;
            }
            return result;
        },
    };
    return { runner: new PostgresTransactionRunner(fake as unknown as PrismaService), opened };
}

const times = (count: number): Error[] => Array.from({ length: count }, conflict);

describe('T3-AC-1 retries of the transaction runner, without a database', () => {
    beforeEach(() => {
        pauses.length = 0;
        vi.spyOn(Math, 'random').mockReturnValue(0);
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('runs the work once in one transaction when nothing fails', async () => {
        const { runner, opened } = prisma([]);
        const work = vi.fn(() => Promise.resolve('done'));

        await expect(runner.run(work)).resolves.toBe('done');

        expect(work).toHaveBeenCalledTimes(1);
        expect(opened.count).toBe(1);
        expect(pauses).toEqual([]);
    });

    it('joins the transaction that is already open instead of starting one', async () => {
        const { runner, opened } = prisma(times(1), true);

        await expect(runner.run(() => Promise.resolve('inner'))).resolves.toBe('inner');

        expect(opened.count).toBe(0);
    });

    it('runs the whole work again after a conflict, up to the last attempt', async () => {
        const { runner, opened } = prisma(times(MAX_ATTEMPTS - 1));
        const work = vi.fn(() => Promise.resolve('done'));

        await expect(runner.run(work)).resolves.toBe('done');

        expect(work).toHaveBeenCalledTimes(MAX_ATTEMPTS);
        expect(opened.count).toBe(MAX_ATTEMPTS);
    });

    it('pauses 50 ms and doubles the pause before each further attempt', async () => {
        const { runner } = prisma(times(MAX_ATTEMPTS - 1));

        await runner.run(() => Promise.resolve(null));

        expect(pauses).toEqual([50, 100, 200, 400]);
    });

    it('adds a jitter below the pause itself', async () => {
        vi.spyOn(Math, 'random').mockReturnValue(0.999);
        const { runner } = prisma(times(2));

        await runner.run(() => Promise.resolve(null));

        expect(pauses).toEqual([99, 199]);
    });

    it('gives up after the last attempt: unavailable, to be retried later', async () => {
        const { runner, opened } = prisma(times(MAX_ATTEMPTS + 1));

        await expect(runner.run(() => Promise.resolve(null))).rejects.toMatchObject({
            code: 'write_conflict',
            retryAfterSeconds: 5,
        });

        expect(opened.count).toBe(MAX_ATTEMPTS);
        expect(pauses).toHaveLength(MAX_ATTEMPTS - 1);
    });

    it('does not retry any other failure and hands a domain error on as it is', async () => {
        const refused = new ConflictError('account_archived', 'archived');
        const { runner, opened } = prisma([]);

        await expect(runner.run(() => Promise.reject(refused))).rejects.toBe(refused);

        expect(opened.count).toBe(1);
        expect(pauses).toEqual([]);
    });

    it('runs the work that changes one balance in turn, and other work beside it', async () => {
        const { runner } = prisma([]);
        const log: string[] = [];
        const work = (name: string) => async (): Promise<void> => {
            log.push(`${name} starts`);
            await new Promise((resolve) => setImmediate(resolve));
            log.push(`${name} ends`);
        };

        await Promise.all([
            runner.run(work('first'), ['card']),
            runner.run(work('second'), ['cash', 'card']),
            runner.run(work('other'), ['savings']),
        ]);

        expect(log.indexOf('second starts')).toBeGreaterThan(log.indexOf('first ends'));
        expect(log.indexOf('other starts')).toBeLessThan(log.indexOf('first ends'));
    });

    /** Work that ends when it is told to. */
    function held() {
        let finish = (): void => undefined;
        let fail = (_error: Error): void => undefined;
        const ended = new Promise<void>((resolve, reject) => {
            finish = resolve;
            fail = reject;
        });
        return {
            work: () => ended,
            finish: () => {
                finish();
            },
            fail: (error: Error) => {
                fail(error);
            },
        };
    }

    it('waits 2 s for its turn, then answers 503 without running', async () => {
        vi.useFakeTimers();
        const { runner } = prisma([]);
        const slow = held();
        const first = runner.run(slow.work, ['card']);
        const work = vi.fn(() => Promise.resolve('done'));
        const late = vi.fn();
        const waiting = runner.run(work, ['card']).catch(late);

        await vi.advanceTimersByTimeAsync(1_999);
        expect(late).not.toHaveBeenCalled();
        await vi.advanceTimersByTimeAsync(1);
        await waiting;

        expect(late).toHaveBeenCalledWith(expect.objectContaining({ code: 'write_conflict' }));
        expect(work).not.toHaveBeenCalled();
        slow.finish();
        await first;
        vi.useRealTimers();
    });

    it('gives the 503 of an unavailable database to the work that waited, not to later work', async () => {
        const { runner } = prisma([]);
        const down = held();
        const first = runner.run(down.work, ['card']);
        const work = vi.fn(() => Promise.resolve('done'));
        const waiting = runner.run(work, ['card']);
        down.fail(Object.assign(new Error('down'), { code: 'ECONNREFUSED' }));

        await expect(first).rejects.toMatchObject({ code: 'database_unavailable' });
        await expect(waiting).rejects.toMatchObject({ code: 'database_unavailable' });
        expect(work).not.toHaveBeenCalled();
        await expect(runner.run(work, ['card'])).resolves.toBe('done');
    });

    it('runs the work that waited for one that only lost its conflicts', async () => {
        const { runner } = prisma(times(MAX_ATTEMPTS));
        const first = runner.run(() => Promise.resolve(null), ['card']);
        const waiting = runner.run(() => Promise.resolve('done'), ['card']);

        await expect(first).rejects.toMatchObject({ code: 'write_conflict' });
        await expect(waiting).resolves.toBe('done');
    });
});
