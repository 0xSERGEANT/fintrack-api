import {
    type IdempotencyStore,
    loadConfig,
    type TransactionRunner,
} from '../../src/common/index.js';
import { MemoryAccountRepository } from '../../src/modules/accounts/adapters/memory/memory-account.repository.js';
import { MemoryBalanceReader } from '../../src/modules/accounts/adapters/memory/memory-balance.reader.js';
import { PostgresAccountRepository } from '../../src/modules/accounts/adapters/postgres/postgres-account.repository.js';
import { PostgresBalanceReader } from '../../src/modules/accounts/adapters/postgres/postgres-balance.reader.js';
import type { AccountRepository } from '../../src/modules/accounts/ports/account.repository.js';
import type { BalanceReader } from '../../src/modules/accounts/ports/balance.reader.js';
import { MemoryBudgetRepository } from '../../src/modules/budgets/adapters/memory/memory-budget.repository.js';
import { MemoryCategoryKindReader } from '../../src/modules/budgets/adapters/memory/memory-category-kind.reader.js';
import { MemorySpendingReader } from '../../src/modules/budgets/adapters/memory/memory-spending.reader.js';
import { PostgresBudgetRepository } from '../../src/modules/budgets/adapters/postgres/postgres-budget.repository.js';
import { PostgresCategoryKindReader } from '../../src/modules/budgets/adapters/postgres/postgres-category-kind.reader.js';
import { PostgresSpendingReader } from '../../src/modules/budgets/adapters/postgres/postgres-spending.reader.js';
import type { BudgetRepository } from '../../src/modules/budgets/ports/budget.repository.js';
import type { CategoryKindReader } from '../../src/modules/budgets/ports/category-kind.reader.js';
import type { SpendingReader } from '../../src/modules/budgets/ports/spending.reader.js';
import { MemoryCategoryRepository } from '../../src/modules/categories/adapters/memory/memory-category.repository.js';
import { PostgresCategoryRepository } from '../../src/modules/categories/adapters/postgres/postgres-category.repository.js';
import type { CategoryRepository } from '../../src/modules/categories/ports/category.repository.js';
import { MemoryStatementAccountReader } from '../../src/modules/statements/adapters/memory/memory-account.reader.js';
import { MemoryMovementReader } from '../../src/modules/statements/adapters/memory/memory-movement.reader.js';
import { PostgresStatementAccountReader } from '../../src/modules/statements/adapters/postgres/postgres-account.reader.js';
import { PostgresMovementReader } from '../../src/modules/statements/adapters/postgres/postgres-movement.reader.js';
import type { StatementAccountReader } from '../../src/modules/statements/ports/account.reader.js';
import type { MovementReader } from '../../src/modules/statements/ports/movement.reader.js';
import { MemoryTransactionRepository } from '../../src/modules/transactions/adapters/memory/memory-transaction.repository.js';
import { PostgresTransactionRepository } from '../../src/modules/transactions/adapters/postgres/postgres-transaction.repository.js';
import type { TransactionRepository } from '../../src/modules/transactions/ports/transaction.repository.js';
import { MemoryTransferRepository } from '../../src/modules/transfers/adapters/memory/memory-transfer.repository.js';
import { PostgresTransferRepository } from '../../src/modules/transfers/adapters/postgres/postgres-transfer.repository.js';
import type { TransferRepository } from '../../src/modules/transfers/ports/transfer.repository.js';
import { MemoryUserRepository } from '../../src/modules/users/adapters/memory/memory-user.repository.js';
import { PostgresUserRepository } from '../../src/modules/users/adapters/postgres/postgres-user.repository.js';
import type { UserRepository } from '../../src/modules/users/ports/user.repository.js';
import { MemoryDatabase } from '../../src/storage/memory-database.js';
import { MemoryIdempotencyStore } from '../../src/storage/memory-idempotency-store.js';
import { MemoryTransactionRunner } from '../../src/storage/memory-transaction-runner.js';
import { PostgresIdempotencyStore } from '../../src/storage/postgres-idempotency-store.js';
import { PostgresTransactionRunner } from '../../src/storage/postgres-transaction-runner.js';
import { PrismaService } from '../../src/storage/prisma.service.js';
import { SqlCounter } from '../../src/storage/sql-counter.js';
import { databaseUrl, resetDatabase } from './database.js';

/** Every storage port of the application, as one storage implements them. */
export interface Ports {
    readonly users: UserRepository;
    readonly accounts: AccountRepository;
    readonly balances: BalanceReader;
    readonly categories: CategoryRepository;
    readonly categoryKinds: CategoryKindReader;
    readonly budgets: BudgetRepository;
    readonly spending: SpendingReader;
    readonly transactions: TransactionRepository;
    readonly transfers: TransferRepository;
    readonly statementAccounts: StatementAccountReader;
    readonly movements: MovementReader;
    readonly idempotency: IdempotencyStore;
    readonly runner: TransactionRunner;
}

/** One storage: `empty` gives its ports over no data, `close` releases its connections. */
export interface Storage {
    empty(): Promise<Ports>;
    close(): Promise<void>;
}

export function memoryStorage(): Storage {
    return {
        empty(): Promise<Ports> {
            const db = new MemoryDatabase();
            return Promise.resolve({
                users: new MemoryUserRepository(db),
                accounts: new MemoryAccountRepository(db),
                balances: new MemoryBalanceReader(db),
                categories: new MemoryCategoryRepository(db),
                categoryKinds: new MemoryCategoryKindReader(db),
                budgets: new MemoryBudgetRepository(db),
                spending: new MemorySpendingReader(db),
                transactions: new MemoryTransactionRepository(db),
                transfers: new MemoryTransferRepository(db),
                statementAccounts: new MemoryStatementAccountReader(db),
                movements: new MemoryMovementReader(db),
                idempotency: new MemoryIdempotencyStore(db),
                runner: new MemoryTransactionRunner(),
            });
        },
        close: () => Promise.resolve(),
    };
}

/** The PostgreSQL adapters over the database of DATABASE_URL. */
export function postgresStorage(): Storage {
    let prisma: PrismaService | undefined;
    return {
        async empty(): Promise<Ports> {
            await resetDatabase();
            prisma ??= new PrismaService(
                loadConfig({ NODE_ENV: 'test', DATABASE_URL: databaseUrl() }),
                new SqlCounter(),
            );
            return {
                users: new PostgresUserRepository(prisma),
                accounts: new PostgresAccountRepository(prisma),
                balances: new PostgresBalanceReader(prisma),
                categories: new PostgresCategoryRepository(prisma),
                categoryKinds: new PostgresCategoryKindReader(prisma),
                budgets: new PostgresBudgetRepository(prisma),
                spending: new PostgresSpendingReader(prisma),
                transactions: new PostgresTransactionRepository(prisma),
                transfers: new PostgresTransferRepository(prisma),
                statementAccounts: new PostgresStatementAccountReader(prisma),
                movements: new PostgresMovementReader(prisma),
                idempotency: new PostgresIdempotencyStore(prisma),
                runner: new PostgresTransactionRunner(prisma),
            };
        },
        async close(): Promise<void> {
            await prisma?.onModuleDestroy();
        },
    };
}
