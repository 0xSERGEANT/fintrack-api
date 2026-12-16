import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
    type IdempotencyRecord,
    IdempotencyStore,
    replayOrRun,
    requestHash,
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

        await replayOrRun(store, undefined, 'h', () => Promise.resolve(++runs));
        const second = await replayOrRun(store, undefined, 'h', () => Promise.resolve(++runs));

        expect(second).toEqual({ statusCode: 201, body: 2 });
        expect(store.records.size).toBe(0);
    });

    it('runs the work once for a key and replays its response for the same body', async () => {
        const store = new FakeStore();
        let runs = 0;
        const work = (): Promise<{ run: number }> => Promise.resolve({ run: ++runs });

        const first = await replayOrRun(store, 'k', 'h', work);
        const again = await replayOrRun(store, 'k', 'h', work);

        expect(first).toEqual({ statusCode: 201, body: { run: 1 } });
        expect(again).toEqual(first);
        expect(runs).toBe(1);
    });

    it('refuses the key with another body: 422, and does not run the work', async () => {
        const store = new FakeStore();
        await replayOrRun(store, 'k', 'h1', () => Promise.resolve('first'));
        let ran = false;

        await expect(
            replayOrRun(store, 'k', 'h2', () => {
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
            replayOrRun(store, 'k', 'h', () => Promise.reject(new Error('boom'))),
        ).rejects.toThrow('boom');
        expect(store.records.size).toBe(0);
        expect(await replayOrRun(store, 'k', 'h', () => Promise.resolve('ok'))).toMatchObject({
            body: 'ok',
        });
    });
});
