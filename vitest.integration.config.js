import { defineConfig } from 'vitest/config';
import { alias } from './scripts/library-alias.mjs';

// `make test-int` (docs/#3/spec.md): the tests that need a real PostgreSQL, which they start
// themselves (ADR 0011); only a running Docker is needed.
export default defineConfig({
    resolve: { alias },
    test: {
        // query-plans.spec.ts stays in tests/db: docs/#2/DEFENSE.md links to it there. The
        // scenarios of task 2 run here too: they check the SQL of the readers, which no coverage
        // or mutation score measures (docs/#3/spec.md).
        include: [
            'tests/integration/**/*.spec.ts',
            'tests/db/query-plans.spec.ts',
            'tests/scenarios/**/*.spec.ts',
        ],
        env: { STORAGE: 'postgres' },
        globalSetup: ['tests/support/postgres-container.ts'],
        setupFiles: ['tests/support/empty-database.ts'],
        // One database for the run, so the files run one after another.
        fileParallelism: false,
        // A real database in a container answers slower than the defaults of 5 s and 10 s allow
        // on a loaded machine.
        testTimeout: 30_000,
        hookTimeout: 60_000,
        fsModuleCache: false,
    },
});
