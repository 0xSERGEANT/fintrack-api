/**
 * The critical logic of docs/#3/spec.md, file by file: each has its own branch-coverage threshold
 * (T3-AC-1), and mutation testing changes exactly these (T3-AC-6). One list, so the two cannot
 * drift apart.
 */
export const CRITICAL_FILES = [
    // Money
    'packages/accounts/src/kernel/money.ts',
    // Balance and statement
    'src/modules/transactions/domain/transaction.ts',
    'src/modules/transactions/transactions.service.ts',
    'src/modules/statements/domain/statement.ts',
    'src/modules/statements/statements.service.ts',
    // Budget month (UTC)
    'src/modules/budgets/domain/budget.ts',
    'src/modules/budgets/budgets.service.ts',
    // Archiving
    'packages/accounts/src/domain/account.ts',
    'packages/accounts/src/accounts.service.ts',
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
/** Mutation score, in percent, below which `make mutation` fails. */
export const MUTATION_SCORE = 80;
