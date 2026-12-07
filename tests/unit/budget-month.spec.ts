import { describe, expect, it } from 'vitest';
import { InvalidInputError } from '../../src/common/domain/index.js';
import { monthRange } from '../../src/modules/budgets/domain/budget.js';

describe('T2-AC-1 budget month', () => {
    it.each([
        ['2026-10', '2026-10-01T00:00:00.000Z', '2026-11-01T00:00:00.000Z'],
        ['2026-02', '2026-02-01T00:00:00.000Z', '2026-03-01T00:00:00.000Z'],
        ['2028-02', '2028-02-01T00:00:00.000Z', '2028-03-01T00:00:00.000Z'],
        ['2026-12', '2026-12-01T00:00:00.000Z', '2027-01-01T00:00:00.000Z'],
        ['0099-12', '0099-12-01T00:00:00.000Z', '0100-01-01T00:00:00.000Z'],
    ])('runs %s from %s to %s, in UTC', (month, from, to) => {
        const range = monthRange(month);

        expect(range.from.toISOString()).toBe(from);
        expect(range.to.toISOString()).toBe(to);
    });

    it.each(['9999-12', 'nope', '2026-1'])('refuses %s', (month) => {
        expect(() => monthRange(month)).toThrow(InvalidInputError);
    });
});
