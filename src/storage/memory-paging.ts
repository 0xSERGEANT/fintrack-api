import { type Page, type PageRequest, toPage } from '../common/index.js';

/**
 * A page of the rows ordered by `id`, the order of the lists without a better one: the same
 * keyset the postgres adapters use (`WHERE id > $after ORDER BY id LIMIT $limit + 1`). UUIDs
 * are lowercase hex, so JavaScript's string order is PostgreSQL's byte order.
 */
export function pageById<T extends { readonly id: string }>(
    rows: Iterable<T>,
    { limit, after }: PageRequest,
): Page<T> {
    const lastSeen = after?.[0];
    const ordered = [...rows]
        .filter((row) => lastSeen === undefined || row.id > lastSeen)
        .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    return toPage(ordered.slice(0, limit + 1), limit, (row) => [row.id]);
}
