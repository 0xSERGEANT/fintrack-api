import { InvalidInputError } from './errors.js';

/** PostgreSQL BIGINT range, so every Money value can be stored as is (ADR 0004). */
export const MIN_MINOR = -(2n ** 63n);
export const MAX_MINOR = 2n ** 63n - 1n;

const CURRENCY = /^[A-Z]{3}$/;
const MINOR_UNITS = /^-?(?:0|[1-9]\d*)$/;

/** Money as it crosses the HTTP boundary: JSON has no bigint, so the amount is a string. */
export interface MoneyJson {
    readonly amountMinor: string;
    readonly currency: string;
}

/**
 * An exact amount in integer minor units of one currency (ADR 0004). Amounts may be negative or
 * zero, since balances can be; "greater than zero" is a rule of transactions and transfers.
 */
export class Money {
    private constructor(
        readonly amountMinor: bigint,
        readonly currency: string,
    ) {}

    static of(amountMinor: bigint, currency: string): Money {
        if (!CURRENCY.test(currency)) {
            throw new InvalidInputError(
                'invalid_currency',
                `Currency "${currency}" must be a three-letter ISO 4217 code`,
            );
        }
        return new Money(checkRange(amountMinor), currency);
    }

    static zero(currency: string): Money {
        return Money.of(0n, currency);
    }

    /** Reads the HTTP form; anything but an integer string, such as `"1.5"` or `"1e3"`, is rejected. */
    static fromJSON(json: MoneyJson): Money {
        if (!MINOR_UNITS.test(json.amountMinor)) {
            throw new InvalidInputError(
                'invalid_amount',
                `Amount "${json.amountMinor}" must be an integer number of minor units`,
            );
        }
        return Money.of(BigInt(json.amountMinor), json.currency);
    }

    plus(other: Money): Money {
        return Money.of(this.amountMinor + this.sameCurrency(other).amountMinor, this.currency);
    }

    minus(other: Money): Money {
        return Money.of(this.amountMinor - this.sameCurrency(other).amountMinor, this.currency);
    }

    /** Negative, zero or positive, like `Array.prototype.sort` comparators. */
    compare(other: Money): -1 | 0 | 1 {
        const difference = this.amountMinor - this.sameCurrency(other).amountMinor;
        return difference < 0n ? -1 : difference > 0n ? 1 : 0;
    }

    equals(other: Money): boolean {
        return this.currency === other.currency && this.amountMinor === other.amountMinor;
    }

    isZero(): boolean {
        return this.amountMinor === 0n;
    }

    isPositive(): boolean {
        return this.amountMinor > 0n;
    }

    /** Called by `JSON.stringify`, which cannot serialize a bigint. */
    toJSON(): MoneyJson {
        return { amountMinor: this.amountMinor.toString(), currency: this.currency };
    }

    private sameCurrency(other: Money): Money {
        if (other.currency !== this.currency) {
            throw new InvalidInputError(
                'currency_mismatch',
                `Cannot combine ${this.currency} with ${other.currency}`,
            );
        }
        return other;
    }
}

function checkRange(amountMinor: bigint): bigint {
    if (amountMinor < MIN_MINOR || amountMinor > MAX_MINOR) {
        throw new InvalidInputError(
            'amount_out_of_range',
            `Amount ${amountMinor.toString()} is outside the supported range`,
        );
    }
    return amountMinor;
}
