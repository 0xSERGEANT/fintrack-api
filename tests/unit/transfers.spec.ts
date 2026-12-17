import { describe, expect, it } from 'vitest';
import {
    InvalidInputError,
    MAX_MINOR,
    MIN_MINOR,
    Money,
    type PageRequest,
    requestHash,
} from '../../src/common/domain/index.js';
import {
    assertDistinctAccounts,
    type CreateTransferInput,
    newTransfer,
    type Transfer,
    toTransferView,
} from '../../src/modules/transfers/domain/transfer.js';
import { TransfersService } from '../../src/modules/transfers/transfers.service.js';
import {
    accountsOver,
    anAccount,
    cursorOf,
    FakeIdempotencyStore,
    RecordingRunner,
    ROW_AT,
    ROW_ID,
    USER,
} from '../support/fake-ports.js';

const FROM = anAccount('from');
const TO = anAccount('to');
const USD = anAccount('usd', { currency: 'USD' });
const INPUT = {
    fromAccountId: 'from',
    toAccountId: 'to',
    amountMinor: '5',
    occurredAt: '2026-10-02T10:00:00Z',
};

const STORED: Transfer = {
    id: 't1',
    fromAccountId: 'from',
    toAccountId: 'to',
    amount: Money.of(5n, 'UAH'),
    occurredAt: new Date('2026-10-02T10:00:00Z'),
};
const SHOWN = {
    id: 't1',
    fromAccountId: 'from',
    toAccountId: 'to',
    amount: { amountMinor: '5', currency: 'UAH' },
    occurredAt: '2026-10-02T10:00:00.000Z',
};

function transfers(balances: Record<string, bigint> = {}) {
    const runner = new RecordingRunner();
    const store = new FakeIdempotencyStore(runner);
    const added: Transfer[] = [];
    const listed: { userId: string; page: PageRequest }[] = [];
    const service = new TransfersService(
        accountsOver(runner, [FROM, TO, USD], balances).service,
        {
            add: (row) => {
                runner.record('add transfer');
                added.push(row);
                return Promise.resolve();
            },
            list: (userId, page) => {
                listed.push({ userId, page });
                return Promise.resolve({ items: [STORED], nextCursor: 'next' });
            },
        },
        store,
        runner,
    );
    return { service, runner, store, added, listed };
}

/** Another value for each field; a new field of the body does not compile without one. */
const CHANGED: Record<keyof CreateTransferInput, string> = {
    fromAccountId: 'usd',
    toAccountId: 'usd',
    amountMinor: '6',
    occurredAt: '2026-10-02T10:00:01Z',
};

describe('T3-AC-6 transfers', () => {
    it('needs two different accounts', () => {
        expect(() => {
            assertDistinctAccounts({ ...INPUT, toAccountId: 'from' });
        }).toThrow(InvalidInputError);
        expect(() => {
            assertDistinctAccounts(INPUT);
        }).not.toThrow();
    });

    it('needs one currency on both sides', () => {
        expect(() => newTransfer(FROM, USD, INPUT)).toThrow(
            expect.objectContaining({ code: 'currency_mismatch' }) as Error,
        );
    });

    it('shows a transfer with its amount as text and its time in UTC', () => {
        expect(toTransferView(STORED)).toEqual(SHOWN);
    });

    it('lists a page of the transfers, after the time and ID of the cursor', async () => {
        const { service, listed } = transfers();

        const page = await service.list(USER, { limit: 3, cursor: cursorOf(ROW_AT, ROW_ID) });

        expect(listed).toEqual([{ userId: USER, page: { limit: 3, after: [ROW_AT, ROW_ID] } }]);
        expect(page).toEqual({ items: [SHOWN], nextCursor: 'next' });
    });

    it('checks both accounts and both balances and stores one transfer in one transaction', async () => {
        const { service, runner, added } = transfers();

        const reply = await service.create(USER, INPUT, 'k1');

        expect(runner.calls).toEqual([
            'find key k1',
            'findById from in transaction',
            'findById to in transaction',
            'balanceOf from in transaction',
            'balanceOf to in transaction',
            'add transfer in transaction',
            'save key k1 in transaction',
        ]);
        expect(runner.accounts).toEqual([['from', 'to']]);
        expect(reply).toEqual({ statusCode: 201, body: { ...SHOWN, id: added[0]?.id } });
    });

    it('refuses one account on both sides before it reads anything', () => {
        const { service, runner } = transfers();

        expect(() => service.create(USER, { ...INPUT, toAccountId: 'from' }, undefined)).toThrow(
            expect.objectContaining({ code: 'same_account' }) as Error,
        );
        expect(runner.calls).toEqual([]);
    });

    it.each([
        ['the source has no room below', { from: MIN_MINOR }],
        ['the target has no room above', { to: MAX_MINOR }],
    ])('moves nothing when %s', async (_case, balances) => {
        const { service, added } = transfers(balances);

        await expect(service.create(USER, INPUT, undefined)).rejects.toMatchObject({
            code: 'balance_out_of_range',
        });
        expect(added).toEqual([]);
    });

    it('takes from the source and gives to the target, up to the limits', async () => {
        const { service } = transfers({ from: MAX_MINOR, to: MIN_MINOR });

        await expect(service.create(USER, INPUT, undefined)).resolves.toMatchObject({
            statusCode: 201,
        });
    });

    it('binds the key to this endpoint and body, and moves once', async () => {
        const { service, store, added } = transfers();

        const first = await service.create(USER, INPUT, 'key');
        const again = await service.create(USER, INPUT, 'key');

        expect(again).toEqual(first);
        expect(added).toHaveLength(1);
        expect(store.records.get('key')?.requestHash).toBe(requestHash('POST /transfers', INPUT));
    });

    it.each(Object.entries(CHANGED))(
        'answers 422 to the key with another %s',
        async (field, to) => {
            const { service, added } = transfers();
            await service.create(USER, INPUT, 'k1');

            await expect(
                service.create(USER, { ...INPUT, [field]: to }, 'k1'),
            ).rejects.toMatchObject({ code: 'idempotency_key_reused' });
            expect(added).toHaveLength(1);
        },
    );
});
