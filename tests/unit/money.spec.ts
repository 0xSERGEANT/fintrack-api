import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
    InvalidInputError,
    MAX_MINOR,
    MIN_MINOR,
    Money,
    type MoneyJson,
} from '../../src/common/index.js';
import '../support/fast-check-seed.js';

/** The domain error code a call throws, `null` if it does not throw, `'other'` for any other error. */
function errorCode(call: () => unknown): string | null {
    try {
        call();
        return null;
    } catch (error) {
        return error instanceof InvalidInputError ? error.code : 'other';
    }
}

const uah = (amount: bigint): Money => Money.of(amount, 'UAH');

/** Amounts whose sum and difference stay in range, so a property never hits the bounds by chance. */
const halfRange = fc.bigInt({ min: MIN_MINOR / 2n, max: MAX_MINOR / 2n });

describe('T1-AC-6 Money', () => {
    describe('bounds', () => {
        it('accepts the PostgreSQL BIGINT range, MIN_MINOR and MAX_MINOR included', () => {
            expect(uah(MIN_MINOR).amountMinor).toBe(-(2n ** 63n));
            expect(uah(MAX_MINOR).amountMinor).toBe(2n ** 63n - 1n);
        });

        it('rejects amounts one beyond each bound', () => {
            expect(errorCode(() => uah(MAX_MINOR + 1n))).toBe('amount_out_of_range');
            expect(errorCode(() => uah(MIN_MINOR - 1n))).toBe('amount_out_of_range');
        });

        it('rejects a sum or difference that leaves the range instead of wrapping', () => {
            expect(errorCode(() => uah(MAX_MINOR).plus(uah(1n)))).toBe('amount_out_of_range');
            expect(errorCode(() => uah(MIN_MINOR).minus(uah(1n)))).toBe('amount_out_of_range');
        });

        it('keeps zero and negative amounts, since balances can be both', () => {
            expect(uah(0n).isZero()).toBe(true);
            expect(uah(-1n).isPositive()).toBe(false);
            expect(Money.zero('EUR').equals(Money.of(0n, 'EUR'))).toBe(true);
        });
    });

    describe('currencies', () => {
        it.each(['uah', 'US', 'EURO', '', 'U4H'])('rejects the currency code %j', (currency) => {
            expect(errorCode(() => Money.of(1n, currency))).toBe('invalid_currency');
        });

        it('refuses to add, subtract or compare two currencies', () => {
            const usd = Money.of(1n, 'USD');
            expect(errorCode(() => uah(1n).plus(usd))).toBe('currency_mismatch');
            expect(errorCode(() => uah(1n).minus(usd))).toBe('currency_mismatch');
            expect(errorCode(() => uah(1n).compare(usd))).toBe('currency_mismatch');
        });

        it('treats equal amounts in two currencies as not equal', () => {
            expect(uah(100n).equals(Money.of(100n, 'USD'))).toBe(false);
        });
    });

    describe('arithmetic', () => {
        it('adds and subtracts integer minor units exactly', () => {
            expect(uah(10n).plus(uah(20n)).amountMinor).toBe(30n);
            expect(uah(10n).minus(uah(25n)).amountMinor).toBe(-15n);
        });

        it('is exact beyond Number.MAX_SAFE_INTEGER, where a number would round', () => {
            const big = BigInt(Number.MAX_SAFE_INTEGER);
            expect(uah(big).plus(uah(2n)).amountMinor).toBe(9_007_199_254_740_993n);
        });

        it('undoes an addition with a subtraction, for any amounts', () => {
            fc.assert(
                fc.property(halfRange, halfRange, (a, b) =>
                    uah(a).plus(uah(b)).minus(uah(b)).equals(uah(a)),
                ),
            );
        });

        it('adds in any order with the same result, for any amounts', () => {
            fc.assert(
                fc.property(halfRange, halfRange, (a, b) =>
                    uah(a)
                        .plus(uah(b))
                        .equals(uah(b).plus(uah(a))),
                ),
            );
        });

        it('compares like bigint, for any amounts', () => {
            fc.assert(
                fc.property(halfRange, halfRange, (a, b) => {
                    const expected = a < b ? -1 : a > b ? 1 : 0;
                    return uah(a).compare(uah(b)) === expected;
                }),
            );
        });
    });

    describe('serialization', () => {
        it('serializes through JSON.stringify with the amount as a string', () => {
            expect(JSON.stringify({ total: uah(12_345n) })).toBe(
                '{"total":{"amountMinor":"12345","currency":"UAH"}}',
            );
        });

        it('keeps every digit of the largest amounts through JSON', () => {
            const json = JSON.stringify(uah(MAX_MINOR));
            expect(json).toContain('"9223372036854775807"');
            expect(Money.fromJSON(JSON.parse(json) as MoneyJson).equals(uah(MAX_MINOR))).toBe(true);
        });

        it('round-trips any amount in range through toJSON and fromJSON', () => {
            fc.assert(
                fc.property(fc.bigInt({ min: MIN_MINOR, max: MAX_MINOR }), (amount) =>
                    Money.fromJSON(uah(amount).toJSON()).equals(uah(amount)),
                ),
            );
        });

        it.each(['1.5', '1e3', '007', '+5', ' 5', '', '0x10', '1_000'])(
            'rejects the amount %j, which is not an integer string',
            (amountMinor) => {
                expect(errorCode(() => Money.fromJSON({ amountMinor, currency: 'UAH' }))).toBe(
                    'invalid_amount',
                );
            },
        );

        it('rejects an integer string beyond the range', () => {
            expect(
                errorCode(() =>
                    Money.fromJSON({ amountMinor: '9223372036854775808', currency: 'UAH' }),
                ),
            ).toBe('amount_out_of_range');
        });
    });
});

describe('T3-AC-6 Money signs', () => {
    it.each([
        [-1n, false, false],
        [0n, true, false],
        [1n, false, true],
    ])('says whether %s is zero or positive', (amount, zero, positive) => {
        const money = Money.of(amount, 'UAH');

        expect([money.isZero(), money.isPositive()]).toEqual([zero, positive]);
    });
});
