import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
    ConflictError,
    type IdempotencyRecord,
    IdempotencyStore,
    replayOrRun,
    requestHash,
    TransactionRunner,
    UnavailableError,
    UnprocessableError,
} from '../../src/common/domain/index.js';

class FakeStore extends IdempotencyStore {
    readonly records = new Map<string, IdempotencyRecord>();

    find(key: string): Promise<IdempotencyRecord | null> {
        return Promise.resolve(this.records.get(key) ?? null);
    }

    save(record: IdempotencyRecord): Promise<void> {
        this.records.set(record.key, record);
        return Promise.resolve();
    }
}

class PlainRunner extends TransactionRunner {
    run<T>(work: () => Promise<T>): Promise<T> {
        return work();
    }
}

const runner = new PlainRunner();

describe('request hash', () => {
    it('does not depend on the order of keys or on undefined members', () => {
        expect(requestHash('POST /x', { a: 1, b: { c: 2, d: [3, { e: 4, f: 5 }] } })).toBe(
            requestHash('POST /x', { b: { d: [3, { f: 5, e: 4 }], c: 2 }, a: 1, note: undefined }),
        );
    });

    // Hashes are stored with their keys, so a release must not change how a body is encoded.
    it('hashes the scope and the body as JSON with sorted keys', () => {
        const body = { c: [1, 2], a: { e: 'x', d: null }, b: true };
        const text = 'POST /x\n{"a":{"d":null,"e":"x"},"b":true,"c":[1,2]}';

        expect(requestHash('POST /x', body)).toBe(createHash('sha256').update(text).digest('hex'));
    });

    it('reads a missing element of a list as null, as JSON does', () => {
        expect(requestHash('POST /x', [undefined])).toBe(requestHash('POST /x', [null]));
        expect(requestHash('POST /x', [undefined])).not.toBe(requestHash('POST /x', []));
    });

    it('differs for another body, another scope, and array order', () => {
        const base = requestHash('POST /x', { a: '1', list: [1, 2] });

        expect(requestHash('POST /x', { a: '2', list: [1, 2] })).not.toBe(base);
        expect(requestHash('POST /y', { a: '1', list: [1, 2] })).not.toBe(base);
        expect(requestHash('POST /x', { a: '1', list: [2, 1] })).not.toBe(base);
    });
});

describe('replayOrRun', () => {
    it('runs the work every time when there is no key, and stores nothing', async () => {
        const store = new FakeStore();
        let runs = 0;

        await replayOrRun(store, runner, { key: undefined, hash: 'h' }, () =>
            Promise.resolve(++runs),
        );
        const second = await replayOrRun(store, runner, { key: undefined, hash: 'h' }, () =>
            Promise.resolve(++runs),
        );

        expect(second).toEqual({ statusCode: 201, body: 2 });
        expect(store.records.size).toBe(0);
    });

    it('runs the work once for a key and replays its response for the same body', async () => {
        const store = new FakeStore();
        let runs = 0;
        const work = (): Promise<{ run: number }> => Promise.resolve({ run: ++runs });

        const first = await replayOrRun(store, runner, { key: 'k', hash: 'h' }, work);
        const again = await replayOrRun(store, runner, { key: 'k', hash: 'h' }, work);

        expect(first).toEqual({ statusCode: 201, body: { run: 1 } });
        expect(again).toEqual(first);
        expect(runs).toBe(1);
    });

    it('refuses the key with another body: 422, and does not run the work', async () => {
        const store = new FakeStore();
        await replayOrRun(store, runner, { key: 'k', hash: 'h1' }, () => Promise.resolve('first'));
        let ran = false;

        await expect(
            replayOrRun(store, runner, { key: 'k', hash: 'h2' }, () => {
                ran = true;
                return Promise.resolve('second');
            }),
        ).rejects.toSatisfy(
            (error: unknown) =>
                error instanceof UnprocessableError && error.code === 'idempotency_key_reused',
        );
        expect(ran).toBe(false);
    });

    it('stores nothing when the work fails, so the request can be repeated', async () => {
        const store = new FakeStore();

        await expect(
            replayOrRun(store, runner, { key: 'k', hash: 'h' }, () =>
                Promise.reject(new Error('boom')),
            ),
        ).rejects.toThrow('boom');
        expect(store.records.size).toBe(0);
        expect(
            await replayOrRun(store, runner, { key: 'k', hash: 'h' }, () => Promise.resolve('ok')),
        ).toMatchObject({
            body: 'ok',
        });
    });

    it('runs parallel requests with one key in turn, so the second gets the first response', async () => {
        const store = new FakeStore();
        let runs = 0;
        const work = async (): Promise<number> => {
            await new Promise((resolve) => setImmediate(resolve));
            return ++runs;
        };

        const replies = await Promise.all([
            replayOrRun(store, runner, { key: 'k', hash: 'h' }, work),
            replayOrRun(store, runner, { key: 'k', hash: 'h' }, work),
            replayOrRun(store, runner, { key: 'k', hash: 'h' }, work),
        ]);

        expect(replies.map((reply) => reply.body)).toEqual([1, 1, 1]);
    });

    it('lets the next request with the key run after one that failed', async () => {
        const store = new FakeStore();

        const [failed, next] = await Promise.allSettled([
            replayOrRun(store, runner, { key: 'k', hash: 'h' }, () =>
                Promise.reject(new Error('boom')),
            ),
            replayOrRun(store, runner, { key: 'k', hash: 'h' }, () => Promise.resolve('ok')),
        ]);

        expect(failed.status).toBe('rejected');
        expect(next).toMatchObject({ status: 'fulfilled', value: { body: 'ok' } });
    });

    it('does not make a request wait for one with another key', async () => {
        const store = new FakeStore();
        let finish = (): void => undefined;
        const slow = replayOrRun(
            store,
            runner,
            { key: 'slow', hash: 'h' },
            () =>
                new Promise<void>((resolve) => {
                    finish = resolve;
                }),
        );

        await expect(
            replayOrRun(store, runner, { key: 'k', hash: 'h' }, () => Promise.resolve('ok')),
        ).resolves.toMatchObject({ body: 'ok' });
        finish();
        await slow;
    });

    describe('when another instance uses the key meanwhile', () => {
        const theirs = { key: 'k', requestHash: 'h', statusCode: 201, response: 'theirs' };
        const inUse = new ConflictError('idempotency_key_in_use', 'The Idempotency-Key is in use');
        /** Work during which the other instance commits, and which then fails. */
        const beaten = (store: FakeStore, error: Error) => (): Promise<string> => {
            store.records.set('k', theirs);
            return Promise.reject(error);
        };

        it('answers with the response of the other', async () => {
            const store = new FakeStore();

            await expect(
                replayOrRun(store, runner, { key: 'k', hash: 'h' }, beaten(store, inUse)),
            ).resolves.toEqual({ statusCode: 201, body: 'theirs' });
        });

        it('refuses another body: 422', async () => {
            const store = new FakeStore();

            await expect(
                replayOrRun(store, runner, { key: 'k', hash: 'other' }, beaten(store, inUse)),
            ).rejects.toMatchObject({ code: 'idempotency_key_reused' });
        });

        it('does not ask a storage that is unavailable again', async () => {
            const store = new FakeStore();
            const down = new UnavailableError('database_unavailable', 'try again', 5);

            await expect(
                replayOrRun(store, runner, { key: 'k', hash: 'h' }, beaten(store, down)),
            ).rejects.toBe(down);
        });
    });
});
