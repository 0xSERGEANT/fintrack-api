import { describe, expect, it } from 'vitest';
import {
    ConflictError,
    InvalidInputError,
    MAX_MINOR,
    MIN_MINOR,
    Money,
    NotFoundError,
} from '../../src/common/domain/index.js';
import { openAccount, toAccountView } from '../../src/modules/accounts/domain/account.js';
import {
    accountsOver,
    anAccount,
    cursorOf,
    RecordingRunner,
    ROW_ID,
    USER,
} from '../support/fake-ports.js';

const CARD = anAccount('card');
const OLD = anAccount('old', { archivedAt: new Date('2026-09-01T00:00:00.000Z') });

const accounts = (balances: Record<string, bigint> = {}) => {
    const runner = new RecordingRunner();
    return { runner, ...accountsOver(runner, [CARD, OLD], balances) };
};

describe('T3-AC-6 accounts', () => {
    it('opens an active account of the user, in a known currency only', () => {
        expect(openAccount(USER, 'Cash', 'UAH')).toEqual({
            id: expect.stringMatching(/^[0-9a-f-]{36}$/) as string,
            userId: USER,
            name: 'Cash',
            currency: 'UAH',
            archivedAt: null,
        });
        expect(() => openAccount(USER, 'Cash', 'hryvnia')).toThrow(InvalidInputError);
    });

    it('shows when an account was archived, or null', () => {
        const view = (account: typeof CARD) =>
            toAccountView({ account, balance: Money.zero('UAH') }).archivedAt;

        expect(view(OLD)).toBe('2026-09-01T00:00:00.000Z');
        expect(view(CARD)).toBeNull();
    });

    it('lists a page of the accounts of the user with their balances', async () => {
        const { service, listed } = accounts({ card: 5n });

        const page = await service.list(USER, { limit: 2, cursor: cursorOf(ROW_ID) });

        expect(listed).toEqual([{ userId: USER, page: { limit: 2, after: [ROW_ID] } }]);
        expect(page.nextCursor).toBe('next');
        expect(page.items[0]).toEqual({
            id: 'card',
            name: 'card',
            currency: 'UAH',
            archivedAt: null,
            balance: { amountMinor: '5', currency: 'UAH' },
        });
    });

    it('stores a new account inside a transaction and shows it with a zero balance', async () => {
        const { service, added, runner } = accounts();

        const view = await service.create(USER, { name: 'Cash', currency: 'USD' });

        expect(runner.calls).toEqual(['add account in transaction']);
        expect(view).toEqual({
            id: added[0]?.id,
            name: 'Cash',
            currency: 'USD',
            archivedAt: null,
            balance: { amountMinor: '0', currency: 'USD' },
        });
    });

    it('archives an account without money, reading and writing in one transaction', async () => {
        const { service, archived, runner } = accounts();

        await service.archive(USER, 'card');

        expect(archived).toEqual([{ userId: USER, id: 'card', at: expect.any(Date) as Date }]);
        expect(runner.calls).toEqual([
            'findById card in transaction',
            'balanceOf card in transaction',
            'markArchived card in transaction',
        ]);
    });

    it.each([1n, -1n])('refuses to archive an account that holds %s', async (balance) => {
        const { service, archived } = accounts({ card: balance });

        const failure = service.archive(USER, 'card');

        await expect(failure).rejects.toThrow(ConflictError);
        await expect(failure).rejects.toMatchObject({ code: 'account_balance_not_zero' });
        expect(archived).toEqual([]);
    });

    it('changes nothing when the account is archived already', async () => {
        const { service, runner } = accounts({ old: 1n });

        await service.archive(USER, 'old');

        expect(runner.calls).toEqual(['findById old in transaction']);
    });

    it('gives an active account for a movement, and refuses an archived or unknown one', async () => {
        const { service } = accounts();

        await expect(service.requireActive(USER, 'card')).resolves.toEqual(CARD);
        await expect(service.requireActive(USER, 'old')).rejects.toMatchObject({
            code: 'account_archived',
        });
        await expect(service.requireActive(USER, 'none')).rejects.toThrow(NotFoundError);
        await expect(service.requireActive('someone', 'card')).rejects.toMatchObject({
            code: 'account_not_found',
        });
    });

    it.each([
        ['up to the largest amount', MAX_MINOR - 2n, 2n],
        ['down to the smallest amount', MIN_MINOR + 2n, -2n],
    ])('has room for a movement %s', async (_case, balance, change) => {
        const { service } = accounts({ card: balance });

        await expect(service.requireRoom(CARD, change)).resolves.toBeUndefined();
    });

    it.each([
        ['above the largest amount', MAX_MINOR - 1n, 2n],
        ['below the smallest amount', MIN_MINOR + 1n, -2n],
    ])('has no room for a movement %s', async (_case, balance, change) => {
        const { service } = accounts({ card: balance });

        await expect(service.requireRoom(CARD, change)).rejects.toMatchObject({
            code: 'balance_out_of_range',
        });
    });
});
