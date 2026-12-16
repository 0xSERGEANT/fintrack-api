import { defineConfig } from 'vitest/config';
import { alias } from './scripts/library-alias.mjs';

// `make e2e` (docs/#3/spec.md): the built application, as a process, on a PostgreSQL that the run
// starts itself (ADR 0011).
export default defineConfig({
    resolve: { alias },
    test: {
        include: ['tests/e2e/**/*.spec.ts'],
        globalSetup: ['tests/support/postgres-container.ts'],
        testTimeout: 30_000,
        hookTimeout: 60_000,
        fsModuleCache: false,
    },
});
