import { defineConfig } from 'vitest/config';
import { alias } from './scripts/library-alias.mjs';

// T3-AC-2 (docs/#3/spec.md): the unit tests alone cover every line and branch of the budgets
// domain and service. A run of its own, because the scenarios would cover them as well.
export default defineConfig({
    resolve: { alias },
    test: {
        include: ['tests/unit/**/*.spec.ts'],
        fsModuleCache: false,
        coverage: {
            provider: 'v8',
            include: [
                'src/modules/budgets/domain/**/*.ts',
                'src/modules/budgets/budgets.service.ts',
            ],
            reporter: ['text', 'json-summary'],
            reportsDirectory: 'reports/coverage/full-module',
            thresholds: { lines: 100, branches: 100 },
        },
    },
});
