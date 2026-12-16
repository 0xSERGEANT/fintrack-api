import { fileURLToPath } from 'node:url';

/** Tests run the sources of the library, not its build, so coverage and mutation see them. */
export const alias = {
    '@fintrack/accounts': fileURLToPath(
        new URL('../packages/accounts/src/index.ts', import.meta.url),
    ),
};
