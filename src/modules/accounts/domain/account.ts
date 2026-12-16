import { randomUUID } from 'node:crypto';
import { Money, type MoneyJson } from '../../../common/domain/index.js';

/** An account of the user in one currency. An archived account keeps its history. */
export interface Account {
    readonly id: string;
    readonly userId: string;
    readonly name: string;
    /** ISO 4217 code; every amount on the account is in this currency. */
    readonly currency: string;
    readonly archivedAt: Date | null;
}

/** An account with its balance, which follows its movements (ADR 0016). */
export interface AccountWithBalance {
    readonly account: Account;
    readonly balance: Money;
}

/** What the API shows of an account. */
export interface AccountView {
    readonly id: string;
    readonly name: string;
    readonly currency: string;
    readonly archivedAt: string | null;
    readonly balance: MoneyJson;
}

/** A new, active account of the user; the currency is checked as a Money currency is. */
export function openAccount(userId: string, name: string, currency: string): Account {
    Money.zero(currency);
    return { id: randomUUID(), userId, name, currency, archivedAt: null };
}

export function toAccountView({ account, balance }: AccountWithBalance): AccountView {
    return {
        id: account.id,
        name: account.name,
        currency: account.currency,
        archivedAt: account.archivedAt?.toISOString() ?? null,
        balance: balance.toJSON(),
    };
}
