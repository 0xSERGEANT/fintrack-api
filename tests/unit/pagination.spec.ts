import { describe, expect, it } from 'vitest';
import { InvalidInputError, pageRequestOf, toPage } from '../../src/common/domain/index.js';

const A = '3fa85f64-5717-4562-b3fc-2c963f66afa6';
const B = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
const AT = '2026-10-21T10:00:00.000Z';

const keysOf = (row: { id: string }): string[] => [row.id];
const encode = (keys: unknown): string => Buffer.from(JSON.stringify(keys)).toString('base64url');

describe('keyset pagination', () => {
    it('has no cursor when every row fits in the page', () => {
        const rows = [{ id: A }, { id: B }];

        expect(toPage(rows, 2, keysOf)).toEqual({ items: rows, nextCursor: null });
        expect(toPage([], 2, keysOf)).toEqual({ items: [], nextCursor: null });
    });

    it('drops the extra row and points the cursor at the last row kept', () => {
        const page = toPage([{ id: A }, { id: B }, { id: 'c' }], 2, keysOf);

        expect(page.items).toEqual([{ id: A }, { id: B }]);
        expect(pageRequestOf({ limit: 2, cursor: page.nextCursor ?? '' }, ['id']).after).toEqual([
            B,
        ]);
    });

    it('gives an opaque URL-safe cursor that carries every sort key', () => {
        const { nextCursor } = toPage([{ id: A }, { id: B }], 1, (row) => [AT, row.id]);

        expect(nextCursor).toMatch(/^[A-Za-z0-9_-]+$/);
        expect(pageRequestOf({ limit: 1, cursor: nextCursor ?? '' }, ['timestamp', 'id'])).toEqual({
            limit: 1,
            after: [AT, A],
        });
    });

    it('starts from the beginning without a cursor', () => {
        expect(pageRequestOf({ limit: 50 }, ['id'])).toEqual({ limit: 50, after: null });
    });

    it.each([
        ['not base64 JSON', 'not-a-cursor', ['id']],
        ['JSON that is not an array', 'e30', ['id']],
        ['an array of the wrong length', encode([A, A]), ['id']],
        ['an array of numbers', encode([1]), ['id']],
        ['an ID that is not a UUID', encode(['a']), ['id']],
        ['an uppercase UUID', encode([A.toUpperCase()]), ['id']],
        [
            'a timestamp without milliseconds',
            encode(['2026-10-21T10:00:00Z', A]),
            ['timestamp', 'id'],
        ],
        [
            'a timestamp that is no date',
            encode(['2026-13-45T10:00:00.000Z', A]),
            ['timestamp', 'id'],
        ],
        ['keys in the wrong order', encode([A, AT]), ['timestamp', 'id']],
    ] as const)('rejects %s as invalid_cursor', (_name, cursor, kinds) => {
        expect(() => pageRequestOf({ limit: 10, cursor }, kinds)).toThrow(InvalidInputError);
        expect(() => pageRequestOf({ limit: 10, cursor }, kinds)).toThrow(
            'The cursor is not valid',
        );
    });
});
