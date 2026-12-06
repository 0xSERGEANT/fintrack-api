import { describe, expect, it } from 'vitest';
import { InvalidInputError, pageRequestOf, toPage } from '../../src/common/domain/index.js';

const keysOf = (row: { id: string }): string[] => [row.id];

describe('keyset pagination', () => {
    it('has no cursor when every row fits in the page', () => {
        const rows = [{ id: 'a' }, { id: 'b' }];

        expect(toPage(rows, 2, keysOf)).toEqual({ items: rows, nextCursor: null });
        expect(toPage([], 2, keysOf)).toEqual({ items: [], nextCursor: null });
    });

    it('drops the extra row and points the cursor at the last row kept', () => {
        const page = toPage([{ id: 'a' }, { id: 'b' }, { id: 'c' }], 2, keysOf);

        expect(page.items).toEqual([{ id: 'a' }, { id: 'b' }]);
        expect(pageRequestOf({ limit: 2, cursor: page.nextCursor ?? '' }, 1).after).toEqual(['b']);
    });

    it('round-trips keys that need escaping, as an opaque URL-safe string', () => {
        const key = 'quo"te/+ é';
        const { nextCursor } = toPage([{ id: key }, { id: 'z' }], 1, keysOf);

        expect(nextCursor).toMatch(/^[A-Za-z0-9_-]+$/);
        expect(pageRequestOf({ limit: 1, cursor: nextCursor ?? '' }, 1).after).toEqual([key]);
    });

    it('starts from the beginning without a cursor', () => {
        expect(pageRequestOf({ limit: 50 }, 1)).toEqual({ limit: 50, after: null });
    });

    it.each([
        ['not base64 JSON', 'not-a-cursor'],
        ['JSON that is not an array', 'e30'],
        ['an array of the wrong length', 'WzEsMl0'],
        ['an array of numbers', 'WzFd'],
    ])('rejects %s as invalid_cursor', (_name, cursor) => {
        expect(() => pageRequestOf({ limit: 10, cursor }, 1)).toThrow(InvalidInputError);
        expect(() => pageRequestOf({ limit: 10, cursor }, 1)).toThrow('The cursor is not valid');
    });
});
