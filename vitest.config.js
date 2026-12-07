import { configDefaults, defineConfig } from 'vitest/config';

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
    },
});
