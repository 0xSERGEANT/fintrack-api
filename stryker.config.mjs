import { CRITICAL_FILES, MUTATION_SCORE } from './scripts/critical-files.mjs';

/**
 * `make mutation` (docs/#3/spec.md, ADR 0012): mutates exactly the critical files and fails below
 * the threshold of the spec.
 */
export default {
    testRunner: 'vitest',
    plugins: ['@stryker-mutator/vitest-runner'],
    vitest: { configFile: 'vitest.mutation.config.js' },
    mutate: [...CRITICAL_FILES],
    // A repeated run tests only what changed; `STRYKER_FLAGS=--force` tests everything again.
    incremental: true,
    incrementalFile: 'reports/mutation/incremental.json',
    reporters: ['clear-text', 'progress', 'html', 'json'],
    htmlReporter: { fileName: 'reports/mutation/index.html' },
    jsonReporter: { fileName: 'reports/mutation/mutation.json' },
    thresholds: { high: 90, low: MUTATION_SCORE, break: MUTATION_SCORE },
    // Not copied into the sandbox: nothing a test reads.
    ignorePatterns: ['ai', 'dist', 'reports', '.pnpm-store'],
};
