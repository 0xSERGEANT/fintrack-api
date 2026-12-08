import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { monthRange } from '../../src/modules/budgets/domain/budget.js';
import '../support/fast-check-seed.js';

const DAY_MS = 24 * 60 * 60 * 1000;

/** Every month the API accepts; December 9999 has no first instant of a next month. */
const month = fc
    .record({ year: fc.integer({ min: 1, max: 9998 }), month: fc.integer({ min: 1, max: 12 }) })
    .map(
        (value) => `${String(value.year).padStart(4, '0')}-${String(value.month).padStart(2, '0')}`,
    );

/** The calendar month an instant falls in, in UTC. */
const monthOf = (instant: number): string => new Date(instant).toISOString().slice(0, 7);

describe('T3-AC-3 a budget month is [first instant, first instant of the next) in UTC', () => {
    it('holds its first and last millisecond and neither neighbour of them', () => {
        fc.assert(
            fc.property(month, (name) => {
                const { from, to } = monthRange(name);
                const start = from.getTime();
                const end = to.getTime();

                expect(from.toISOString()).toBe(`${name}-01T00:00:00.000Z`);
                expect(monthOf(end - 1)).toBe(name);
                expect(monthOf(end)).not.toBe(name);
                if (name !== '0001-01') {
                    expect(monthOf(start - 1)).not.toBe(name);
                }
                expect([28, 29, 30, 31]).toContain((end - start) / DAY_MS);
            }),
        );
    });

    it('ends where the next month begins', () => {
        fc.assert(
            fc.property(month, (name) => {
                const { to } = monthRange(name);
                const next = monthOf(to.getTime());
                fc.pre(next !== '9999-12');

                expect(monthRange(next).from).toEqual(to);
            }),
        );
    });
});
