import { InvalidInputError } from './errors.js';

/** The `limit` and `cursor` of a list query, as the HTTP layer hands them over. */
export interface PageQuery {
    readonly limit: number;
    readonly cursor?: string | undefined;
}

/** A page request as a port sees it: the size, and the keys of the last row seen (decoded). */
export interface PageRequest {
    readonly limit: number;
    readonly after: readonly string[] | null;
}

/** A page of a list; `nextCursor` is null on the last page. */
export interface Page<T> {
    readonly items: readonly T[];
    readonly nextCursor: string | null;
}

/**
 * The cursor is opaque to clients: the sort keys of the last row, as base64url JSON. Keyset
 * pagination, so a page costs the same at any depth, and rows added meanwhile do not shift it.
 */
function encodeCursor(keys: readonly string[]): string {
    return Buffer.from(JSON.stringify(keys)).toString('base64url');
}

/** What a sort key of a cursor holds; the cursor is checked, so garbage never reaches a query. */
type CursorKey = 'id' | 'timestamp';

const KEY_FORMAT: Record<CursorKey, RegExp> = {
    id: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    timestamp: /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/,
};

function isKeys(value: unknown, kinds: readonly CursorKey[]): value is string[] {
    return (
        Array.isArray(value) &&
        value.length === kinds.length &&
        value.every(
            (key, index) =>
                typeof key === 'string' &&
                KEY_FORMAT[kinds[index] ?? 'id'].test(key) &&
                (kinds[index] !== 'timestamp' || !Number.isNaN(Date.parse(key))),
        )
    );
}

/** A malformed cursor is a client error (400), whatever is wrong with it. */
function decodeCursor(cursor: string, kinds: readonly CursorKey[]): readonly string[] {
    let keys: unknown;
    try {
        keys = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
    } catch {
        keys = null;
    }
    if (!isKeys(keys, kinds)) {
        throw new InvalidInputError('invalid_cursor', 'The cursor is not valid');
    }
    return keys;
}

/** The request of a list query: `kinds` are the sort keys that the list's cursor carries. */
export function pageRequestOf(
    { limit, cursor }: PageQuery,
    kinds: readonly CursorKey[],
): PageRequest {
    return { limit, after: cursor === undefined ? null : decodeCursor(cursor, kinds) };
}

/**
 * Builds the page from rows read in order with one row more than `limit`: the extra row only
 * tells that there is a next page.
 */
export function toPage<T>(
    rows: readonly T[],
    limit: number,
    keysOf: (row: T) => readonly string[],
): Page<T> {
    const items = rows.slice(0, limit);
    const last = items.at(-1);
    return {
        items,
        nextCursor: rows.length > limit && last !== undefined ? encodeCursor(keysOf(last)) : null,
    };
}
