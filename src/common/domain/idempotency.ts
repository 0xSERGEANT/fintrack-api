import { createHash } from 'node:crypto';
import { type TransactionRunner, UnavailableError, UnprocessableError } from '@fintrack/accounts';
import { Turns } from './turns.js';

/** What is kept of a request that carried an `Idempotency-Key` (ADR 0010). */
export interface IdempotencyRecord {
    readonly key: string;
    readonly requestHash: string;
    readonly statusCode: number;
    readonly response: unknown;
}

/**
 * Storage of the keys. `save` fails on a key that exists, as the UNIQUE constraint of the
 * database does. A class, so it is also the injection token.
 */
export abstract class IdempotencyStore {
    abstract find(key: string): Promise<IdempotencyRecord | null>;
    abstract save(record: IdempotencyRecord): Promise<void>;

    private readonly turns = new Turns();

    /** Runs the requests of this process that carry one key one after another, in their order. */
    inTurn<T>(key: string, request: () => Promise<T>): Promise<T> {
        return this.turns.take([key], request);
    }
}

/** The answer of a write: the status the client gets and its body. */
export interface Reply<T> {
    readonly statusCode: number;
    readonly body: T;
}

/** JSON with sorted keys and no `undefined`, so equal bodies give equal text in any key order. */
function canonicalJson(value: unknown): string {
    if (Array.isArray(value)) {
        return `[${value.map(canonicalJson).join(',')}]`;
    }
    if (typeof value === 'object' && value !== null) {
        const entries = Object.entries(value)
            .filter(([, member]) => member !== undefined)
            .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
            .map(([name, member]) => `${JSON.stringify(name)}:${canonicalJson(member)}`);
        return `{${entries.join(',')}}`;
    }
    return value === undefined ? 'null' : JSON.stringify(value);
}

/** The hash a key is bound to: the endpoint and the validated body. */
export function requestHash(scope: string, body: unknown): string {
    return createHash('sha256')
        .update(`${scope}\n${canonicalJson(body)}`)
        .digest('hex');
}

const CREATED = 201;

/** What `replayOrRun` knows of a request. */
export interface KeyedRequest {
    readonly key: string | undefined;
    readonly hash: string;
    /** The accounts whose balance the request changes, for `TransactionRunner.run`. */
    readonly accounts?: readonly string[];
}

/** The stored response of a key that was seen, or 422 when it came with another body. */
function replay<T>(seen: IdempotencyRecord, hash: string): Reply<T> {
    if (seen.requestHash !== hash) {
        throw new UnprocessableError(
            'idempotency_key_reused',
            'The Idempotency-Key was used with another request body',
        );
    }
    // Only a response this code stored comes back, so it has the type `work` returned.
    return { statusCode: seen.statusCode, body: seen.response as T };
}

/**
 * Runs `work` in a transaction, once per key. Without a key it just runs. With a key that was
 * seen, the stored response is replayed when the body is the same, and the request is refused
 * (422) when it is not. A request that fails stores nothing, so it can be repeated: the key and
 * the record commit together.
 *
 * The key is looked up before the transaction, not in it: a SERIALIZABLE transaction that looks
 * for a key conflicts with every other one that adds a key near it (ADR 0019). So another
 * instance can use the key in between; then `save`, or a rule that its write broke, fails here,
 * and the second look finds its response.
 */
export async function replayOrRun<T>(
    store: IdempotencyStore,
    runner: TransactionRunner,
    { key, hash, accounts }: KeyedRequest,
    work: () => Promise<T>,
): Promise<Reply<T>> {
    if (key === undefined) {
        return { statusCode: CREATED, body: await runner.run(work, accounts) };
    }
    return store.inTurn(key, async () => {
        const seen = await store.find(key);
        if (seen !== null) {
            return replay<T>(seen, hash);
        }
        try {
            return await runner.run(async () => {
                const body = await work();
                await store.save({ key, requestHash: hash, statusCode: CREATED, response: body });
                return { statusCode: CREATED, body };
            }, accounts);
        } catch (error) {
            const winner = error instanceof UnavailableError ? null : await store.find(key);
            if (winner === null) {
                throw error;
            }
            return replay<T>(winner, hash);
        }
    });
}
