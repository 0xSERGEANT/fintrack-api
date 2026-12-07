import { Injectable } from '@nestjs/common';
import type { IdempotencyRecord } from '../common/index.js';

/** A user as the in-memory database stores it. */
interface UserRow {
    readonly id: string;
    readonly email: string;
    readonly passwordHash: string;
}

interface AccountRow {
    readonly id: string;
    readonly userId: string;
    readonly name: string;
    readonly currency: string;
    readonly archivedAt: Date | null;
}

interface CategoryRow {
    readonly id: string;
    readonly userId: string;
    readonly name: string;
    readonly kind: 'income' | 'expense';
}

/** A transaction; its kind is its category's, as in the relational model (ADR 0005). */
interface TransactionRow {
    readonly id: string;
    readonly accountId: string;
    readonly categoryId: string;
    readonly amountMinor: bigint;
    readonly occurredAt: Date;
    readonly note: string | null;
}

interface TransferRow {
    readonly id: string;
    readonly fromAccountId: string;
    readonly toAccountId: string;
    readonly amountMinor: bigint;
    readonly occurredAt: Date;
}

interface BudgetRow {
    readonly id: string;
    readonly categoryId: string;
    readonly month: string;
    readonly currency: string;
    readonly limitMinor: bigint;
}

/**
 * The one shared in-memory database of the memory adapters (docs/#2/spec.md, "Adapters and
 * boundaries"). Every module's adapter reads and writes its tables here, so a reader adapter, such
 * as the balances of accounts, sees movements without importing the module that owns them (B3).
 * A new application gets a new, empty database; the user is seeded by the users module.
 */
@Injectable()
export class MemoryDatabase {
    readonly users = new Map<string, UserRow>();
    readonly accounts = new Map<string, AccountRow>();
    readonly categories = new Map<string, CategoryRow>();
    readonly transactions = new Map<string, TransactionRow>();
    readonly transfers = new Map<string, TransferRow>();
    readonly budgets = new Map<string, BudgetRow>();
    readonly idempotencyKeys = new Map<string, IdempotencyRecord>();
}
