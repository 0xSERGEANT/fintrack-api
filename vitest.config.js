import { configDefaults, defineConfig } from 'vitest/config';
import { CRITICAL_BRANCHES, CRITICAL_FILES, OVERALL_BRANCHES } from './scripts/critical-files.mjs';

// NestJS dependency injection needs emitted decorator metadata. Vite's built-in TypeScript
// transformer (oxc) takes experimentalDecorators and emitDecoratorMetadata from tsconfig.json,
// so tests and the tsc build share one set of compiler settings.
export default defineConfig({
    test: {
        include: ['tests/**/*.spec.ts'],
        // The tests of tests/db need a running, migrated PostgreSQL: `make test-db` sets DB_TESTS.
        exclude:
            process.env.DB_TESTS === undefined
                ? [...configDefaults.exclude, 'tests/db/**']
                : configDefaults.exclude,
        // The persistent transform cache is not invalidated when tsconfig.json changes, so a
        // compiler-option change could be tested against stale output.
        fsModuleCache: false,
        // `make coverage` (docs/#3/spec.md): branches, on the tests that need no database.
        coverage: {
            provider: 'v8',
            include: ['src/**/*.ts'],
            // The entry point, the generated client, and the adapters that need a database:
            // `make test-int` checks those.
            exclude: ['src/main.ts', 'src/storage/generated/**', 'src/**/adapters/postgres/**'],
            reporter: ['text', 'json', 'json-summary'],
            reportsDirectory: 'reports/coverage',
            thresholds: {
                branches: OVERALL_BRANCHES,
                ...Object.fromEntries(
                    CRITICAL_FILES.map((file) => [file, { branches: CRITICAL_BRANCHES }]),
                ),
            },
        },
    },
});
