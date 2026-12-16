import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { MAX_MINOR, MIN_MINOR, Money, type MoneyJson } from '../../src/common/domain/index.js';
import '../support/fast-check-seed.js';

/** Every amount Money accepts, far beyond the safe integers of a float. */
const amount = fc.bigInt({ min: MIN_MINOR, max: MAX_MINOR });
/** Amounts whose sum and difference stay in range, so a property never meets the bounds by chance. */
const half = fc.bigInt({ min: MIN_MINOR / 2n, max: MAX_MINOR / 2n });
const uah = (value: bigint): Money => Money.of(value, 'UAH');

// A failure prints the seed and the path of the counterexample, which reproduce the run.
describe('T3-AC-3 Money keeps precision', () => {
    it('survives JSON in both directions without losing a minor unit', () => {
        fc.assert(
            fc.property(amount, (value) => {
                const wire = JSON.parse(JSON.stringify(uah(value))) as MoneyJson;

                expect(wire.amountMinor).toBe(value.toString());
                expect(Money.fromJSON(wire).amountMinor).toBe(value);
            }),
        );
    });

    it('adds and subtracts exactly, and the one undoes the other', () => {
        fc.assert(
            fc.property(half, half, (a, b) => {
                const sum = uah(a).plus(uah(b));

                expect(sum.amountMinor).toBe(a + b);
                expect(sum.minus(uah(b)).amountMinor).toBe(a);
            }),
        );
    });

    it('orders amounts as the integers they are', () => {
        fc.assert(
            fc.property(amount, amount, (a, b) => {
                expect(uah(a).compare(uah(b))).toBe(a < b ? -1 : a > b ? 1 : 0);
                expect(uah(a).compare(uah(a))).toBe(0);
                expect(uah(a).equals(uah(b))).toBe(a === b);
            }),
        );
    });
});
