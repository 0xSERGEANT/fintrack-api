import { configDefaults, defineConfig } from 'vitest/config';
import { alias } from './scripts/library-alias.mjs';
import { CRITICAL_BRANCHES, CRITICAL_FILES, OVERALL_BRANCHES } from './scripts/critical-files.mjs';

// NestJS dependency injection needs emitted decorator metadata. Vite's built-in TypeScript
// transformer (oxc) takes experimentalDecorators and emitDecoratorMetadata from tsconfig.json,
// so tests and the tsc build share one set of compiler settings.
export default defineConfig({
    resolve: { alias },
    test: {
        include: ['tests/**/*.spec.ts', 'packages/accounts/tests/**/*.spec.ts'],
        // These need Docker and have their own configs: `make test-int` and `make e2e`.
        exclude: [...configDefaults.exclude, 'tests/db/**', 'tests/integration/**', 'tests/e2e/**'],
        // The persistent transform cache is not invalidated when tsconfig.json changes, so a
        // compiler-option change could be tested against stale output.
        fsModuleCache: false,
        // `make coverage` (docs/#3/spec.md): branches, on the tests that need no database.
        coverage: {
            provider: 'v8',
            include: ['src/**/*.ts', 'packages/accounts/src/**/*.ts'],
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
