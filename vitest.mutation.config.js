import { defineConfig } from 'vitest/config';
import { alias } from './scripts/library-alias.mjs';

// The tests that kill mutants (ADR 0012): unit and property tests only, so that a run stays
// short. Read by Stryker (stryker.config.mjs).
export default defineConfig({
    resolve: { alias },
    test: {
        include: [
            'tests/unit/**/*.spec.ts',
            'tests/property/**/*.spec.ts',
            'packages/accounts/tests/**/*.spec.ts',
        ],
        fsModuleCache: false,
    },
});
