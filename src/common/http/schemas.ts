import { z } from 'zod';

/** Building blocks for the Zod DTOs of the domain modules, so every endpoint validates alike. */

export const idSchema = z.uuid();

const CURRENCY_MESSAGE = 'must be a three-letter ISO 4217 code such as UAH';
/** The currencies that the ICU data of Node.js knows; made-up codes such as ZZZ are not among them. */
const CURRENCIES = new Set(Intl.supportedValuesOf('currency'));

/**
 * A currency that a client may choose. Only input is checked against the list: `Money` keeps to the
 * shape of a code, so a stored amount stays readable when ISO 4217 retires its currency.
 */
export const currencySchema = z
    .string()
    .regex(/^[A-Z]{3}$/, { error: CURRENCY_MESSAGE, abort: true })
    .refine((code) => CURRENCIES.has(code), CURRENCY_MESSAGE);

/** An amount in minor units as a string, since JSON has no bigint (ADR 0004); always > 0. */
export const positiveMinorUnitsSchema = z
    .string()
    .regex(/^[1-9]\d*$/, 'must be a positive integer number of minor units, such as "1250"');

/** A calendar month in UTC, as budgets are kept per month. */
export const monthSchema = z
    .string()
    .regex(/^\d{4}-(?:0[1-9]|1[0-2])$/, 'must be a month as YYYY-MM');

export const dateTimeSchema = z.iso.datetime({ offset: true });

export const idParamsSchema = z.object({ id: idSchema });

/** `limit` and `cursor` of every list (docs/#2/spec.md): 1-100 rows, 50 by default. */
export const pageQuerySchema = z.object({
    limit: z.coerce.number().int().min(1).max(100).default(50),
    cursor: z.string().min(1).max(512).optional(),
});
