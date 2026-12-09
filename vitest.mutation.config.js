import { defineConfig } from 'vitest/config';

// The tests that kill mutants (ADR 0012): unit and property tests only, so that a run stays
// short. Read by Stryker (stryker.config.mjs).
export default defineConfig({
    test: {
        include: ['tests/unit/**/*.spec.ts', 'tests/property/**/*.spec.ts'],
        fsModuleCache: false,
    },
});
