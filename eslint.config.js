import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import { defineConfig, globalIgnores } from 'eslint/config';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default defineConfig(
    globalIgnores([
        'ai/',
        'dist/',
        'packages/accounts/dist/',
        'coverage/',
        'reports/',
        '.stryker-tmp/',
        'src/storage/generated/',
        'src/health/build-info.generated.ts',
    ]),
    js.configs.recommended,
    {
        // Scripts and tool configs run directly by Node, so Node's globals (process, console) are
        // defined.
        files: ['scripts/**/*.mjs', 'prisma.config.mjs', 'stryker.config.mjs', 'vitest*.config.js'],
        languageOptions: { globals: globals.node },
    },
    {
        // Run by k6 in its container, which gives each script the variables of the run.
        files: ['scripts/load.k6.js'],
        languageOptions: { globals: { __ENV: 'readonly' } },
    },
    {
        files: ['**/*.ts'],
        extends: [tseslint.configs.strictTypeChecked, tseslint.configs.stylisticTypeChecked],
        languageOptions: {
            parserOptions: {
                projectService: true,
                tsconfigRootDir: import.meta.dirname,
            },
        },
        rules: {
            // NestJS modules are empty classes configured entirely through the @Module decorator.
            '@typescript-eslint/no-extraneous-class': ['error', { allowWithDecorator: true }],
            // A controller takes its validated DTO even when it does not use it yet: validation
            // must still run, and the DTO documents the endpoint (task #1 endpoints answer 501).
            // Only arguments named `_name` may stay unused; unused variables, imports and other
            // arguments are still errors.
            '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
        },
    },
    // Must stay last: turns off stylistic rules that conflict with Prettier.
    prettier,
);
