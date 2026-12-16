/**
 * The data set of the load scenarios (docs/#5/spec.md): the same rows with the same IDs on every
 * call, from a fixed seed. Pure, so a test can compare two calls; scripts/seed-load.mjs writes it.
 */
const CURRENCY = 'UAH';
const SIZE = {
    accounts: 5,
    expenseCategories: 15,
    incomeCategories: 5,
    transactions: 50_000,
    transfers: 2_000,
};
/** The movements are spread over `[FROM, TO)`. */
export const FROM = Date.UTC(2021, 0, 1);
export const TO = Date.UTC(2026, 0, 1);
const SEED = 20_260_101;

/** A UUID of version 4 form that says what it is (`kind`, a hex digit) and which (`index`). */
function id(kind, index) {
    return `${kind}0000000-0000-4000-8000-${index.toString(16).padStart(12, '0')}`;
}

/** mulberry32: a small seeded generator of numbers in [0, 1). */
function random(seed) {
    let state = seed;
    return () => {
        state = (state + 0x6d_2b_79_f5) | 0;
        let value = Math.imul(state ^ (state >>> 15), 1 | state);
        value ^= value + Math.imul(value ^ (value >>> 7), 61 | value);
        return ((value ^ (value >>> 14)) >>> 0) / 4_294_967_296;
    };
}

export function dataSet() {
    const next = random(SEED);
    const integer = (from, to) => from + Math.floor(next() * (to - from + 1));
    const moment = () => new Date(FROM + Math.floor(next() * (TO - FROM))).toISOString();
    const list = (length, make) => Array.from({ length }, (_, index) => make(index));

    const accounts = list(SIZE.accounts, (index) => ({
        id: id('a', index),
        name: `Account ${index + 1}`,
        currency: CURRENCY,
    }));
    const categories = list(SIZE.expenseCategories + SIZE.incomeCategories, (index) => {
        const kind = index < SIZE.expenseCategories ? 'expense' : 'income';
        return { id: id('c', index), name: `${kind} ${index + 1}`, kind };
    });
    // Nine movements of ten are expenses, as in a household.
    const transactions = list(SIZE.transactions, (index) => {
        const expense = next() < 0.9;
        const category = expense
            ? integer(0, SIZE.expenseCategories - 1)
            : SIZE.expenseCategories + integer(0, SIZE.incomeCategories - 1);
        return {
            id: id('b', index),
            accountId: accounts[integer(0, SIZE.accounts - 1)].id,
            categoryId: categories[category].id,
            amountMinor: expense ? integer(100, 50_000) : integer(100_000, 5_000_000),
            occurredAt: moment(),
        };
    });
    const transfers = list(SIZE.transfers, (index) => {
        const from = integer(0, SIZE.accounts - 1);
        const to = (from + integer(1, SIZE.accounts - 1)) % SIZE.accounts;
        return {
            id: id('d', index),
            fromAccountId: accounts[from].id,
            toAccountId: accounts[to].id,
            amountMinor: integer(10_000, 500_000),
            occurredAt: moment(),
        };
    });
    // Every expense category has a budget in every month of the period.
    const months = list(60, (index) =>
        new Date(Date.UTC(2021, index, 1)).toISOString().slice(0, 7),
    );
    const budgets = months.flatMap((month, m) =>
        list(SIZE.expenseCategories, (c) => ({
            id: id('e', m * SIZE.expenseCategories + c),
            categoryId: categories[c].id,
            month,
            currency: CURRENCY,
            limitMinor: integer(100_000, 2_000_000),
        })),
    );
    return { accounts, categories, transactions, transfers, budgets };
}
