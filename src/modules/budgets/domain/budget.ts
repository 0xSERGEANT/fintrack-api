import { randomUUID } from 'node:crypto';
import { InvalidInputError, Money, type MoneyJson } from '../../../common/domain/index.js';

/**
 * A spending limit for one expense category in one calendar month (UTC), in one currency: only
 * expenses on accounts of that currency count against it.
 */
export interface Budget {
    readonly id: string;
    readonly categoryId: string;
    /** `YYYY-MM`; the month runs from its first day to the first day of the next month, in UTC. */
    readonly month: string;
    readonly limit: Money;
}

/** A budget and what was spent against it, in the currency of its limit. */
export interface BudgetUsage {
    readonly budget: Budget;
    readonly spent: Money;
}

/** A request to set a limit, as validated at the HTTP boundary. */
export interface SetBudgetInput {
    readonly categoryId: string;
    readonly month: string;
    readonly limitMinor: string;
    readonly currency: string;
}

/** What the API shows of a budget that was just set. */
export interface BudgetView {
    readonly id: string;
    readonly categoryId: string;
    readonly month: string;
    readonly limit: MoneyJson;
}

/** What the API shows of a budget in a month: the limit, what is spent, and what remains. */
export interface BudgetUsageView {
    readonly categoryId: string;
    readonly month: string;
    readonly limit: MoneyJson;
    readonly spent: MoneyJson;
    /** Negative once the limit is exceeded. */
    readonly remaining: MoneyJson;
}

const MONTH = /^(\d{4})-(\d{2})$/;

function firstOf(year: number, month: number): Date {
    return new Date(
        `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-01T00:00:00.000Z`,
    );
}

/** `[from, to)` of a month in UTC: its first instant, and the first instant of the next month. */
export function monthRange(month: string): { readonly from: Date; readonly to: Date } {
    const match = MONTH.exec(month);
    const year = Number(match?.[1]);
    const index = Number(match?.[2]);
    const from = firstOf(year, index);
    const to = index === 12 ? firstOf(year + 1, 1) : firstOf(year, index + 1);
    if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) {
        throw new InvalidInputError('invalid_month', `Month "${month}" is not a supported month`);
    }
    return { from, to };
}

export function newBudget(input: SetBudgetInput): Budget {
    monthRange(input.month);
    return {
        id: randomUUID(),
        categoryId: input.categoryId,
        month: input.month,
        limit: Money.fromJSON({ amountMinor: input.limitMinor, currency: input.currency }),
    };
}

export function toBudgetView({ id, categoryId, month, limit }: Budget): BudgetView {
    return { id, categoryId, month, limit: limit.toJSON() };
}

export function toBudgetUsageView({ budget, spent }: BudgetUsage): BudgetUsageView {
    return {
        categoryId: budget.categoryId,
        month: budget.month,
        limit: budget.limit.toJSON(),
        spent: spent.toJSON(),
        remaining: budget.limit.minus(spent).toJSON(),
    };
}
