import { createHash } from 'node:crypto';
import { UnprocessableError } from '@fintrack/accounts';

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

/**
 * Runs `work`, once per key. Without a key it just runs. With a key that was seen, the stored
 * response is replayed when the body is the same, and the request is refused (422) when it is
 * not. A request that fails stores nothing, so it can be repeated. Call it inside the
 * transaction of the write, so the key and the record commit together.
 */
export async function replayOrRun<T>(
    store: IdempotencyStore,
    key: string | undefined,
    hash: string,
    work: () => Promise<T>,
): Promise<Reply<T>> {
    if (key === undefined) {
        return { statusCode: CREATED, body: await work() };
    }
    const seen = await store.find(key);
    if (seen !== null) {
        if (seen.requestHash !== hash) {
            throw new UnprocessableError(
                'idempotency_key_reused',
                'The Idempotency-Key was used with another request body',
            );
        }
        // Only a response this code stored comes back, so it has the type `work` returned.
        return { statusCode: seen.statusCode, body: seen.response as T };
    }
    const body = await work();
    await store.save({ key, requestHash: hash, statusCode: CREATED, response: body });
    return { statusCode: CREATED, body };
}
