/**
 * The critical logic of docs/#3/spec.md, file by file: each has its own branch-coverage threshold
 * (T3-AC-1). One list, so coverage and mutation testing cannot drift apart.
 */
export const CRITICAL_FILES = [
    // Money
    'src/common/domain/money.ts',
    // Balance and statement
    'src/modules/transactions/domain/transaction.ts',
    'src/modules/transactions/transactions.service.ts',
    'src/modules/statements/domain/statement.ts',
    'src/modules/statements/statements.service.ts',
    // Budget month (UTC)
    'src/modules/budgets/domain/budget.ts',
    'src/modules/budgets/budgets.service.ts',
    // Archiving
    'src/modules/accounts/domain/account.ts',
    'src/modules/accounts/accounts.service.ts',
    // Transfer
    'src/modules/transfers/domain/transfer.ts',
    'src/modules/transfers/transfers.service.ts',
    // Idempotency
    'src/common/domain/idempotency.ts',
    // Retries
    'src/storage/postgres-transaction-runner.ts',
    'src/storage/postgres-errors.ts',
];

/** Branches, in percent: of each critical file, and of everything that is measured. */
export const CRITICAL_BRANCHES = 90;
export const OVERALL_BRANCHES = 80;
