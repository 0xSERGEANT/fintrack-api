import {
    type IdempotencyRecord,
    IdempotencyStore,
    Money,
    type PageRequest,
    TransactionRunner,
} from '../../src/common/domain/index.js';
import { AccountsService } from '@fintrack/accounts';
import type { Account, AccountWithBalance } from '@fintrack/accounts';

/** A runner that knows whether a call is made inside `run`, and records each call with it. */
export class RecordingRunner extends TransactionRunner {
    readonly calls: string[] = [];
    /** The accounts named by each run. */
    readonly accounts: (readonly string[] | undefined)[] = [];
    private inside = false;

    record(call: string): void {
        this.calls.push(this.inside ? `${call} in transaction` : call);
    }

    async run<T>(work: () => Promise<T>, accounts?: readonly string[]): Promise<T> {
        this.accounts.push(accounts);
        this.inside = true;
        try {
            return await work();
        } finally {
            this.inside = false;
        }
    }
}

export class FakeIdempotencyStore extends IdempotencyStore {
    readonly records = new Map<string, IdempotencyRecord>();

    constructor(private readonly runner: RecordingRunner) {
        super();
    }

    find(key: string): Promise<IdempotencyRecord | null> {
        this.runner.record(`find key ${key}`);
        return Promise.resolve(this.records.get(key) ?? null);
    }

    save(record: IdempotencyRecord): Promise<void> {
        this.runner.record(`save key ${record.key}`);
        this.records.set(record.key, record);
        return Promise.resolve();
    }
}

export const USER = 'user-1';
/** An ID and a time in the form a cursor carries. */
export const ROW_ID = '00000000-0000-4000-8000-0000000000ff';
export const ROW_AT = '2026-10-01T00:00:00.000Z';

export const cursorOf = (...keys: string[]): string =>
    Buffer.from(JSON.stringify(keys)).toString('base64url');

export const anAccount = (id: string, over: Partial<Account> = {}): Account => ({
    id,
    userId: USER,
    name: id,
    currency: 'UAH',
    archivedAt: null,
    ...over,
});

/** The real accounts service over fake ports that hold the given accounts and balances. */
export function accountsOver(
    runner: RecordingRunner,
    accounts: readonly Account[],
    balances: Record<string, bigint> = {},
) {
    const added: Account[] = [];
    const archived: { userId: string; id: string; at: Date }[] = [];
    const listed: { userId: string; page: PageRequest }[] = [];
    const balanceOf = (account: Account): Money =>
        Money.of(balances[account.id] ?? 0n, account.currency);

    const service = new AccountsService(
        {
            findById: (userId, id) => {
                runner.record(`findById ${id}`);
                const found = accounts.find((row) => row.id === id && row.userId === userId);
                return Promise.resolve(found ?? null);
            },
            add: (account) => {
                runner.record('add account');
                added.push(account);
                return Promise.resolve();
            },
            markArchived: (userId, id, at) => {
                runner.record(`markArchived ${id}`);
                archived.push({ userId, id, at });
                return Promise.resolve();
            },
        },
        {
            balanceOf: (account) => {
                runner.record(`balanceOf ${account.id}`);
                return Promise.resolve(balanceOf(account));
            },
            listWithBalances: (userId, page) => {
                listed.push({ userId, page });
                const items: AccountWithBalance[] = accounts.map((account) => ({
                    account,
                    balance: balanceOf(account),
                }));
                return Promise.resolve({ items, nextCursor: 'next' });
            },
        },
        runner,
    );
    return { service, added, archived, listed };
}
