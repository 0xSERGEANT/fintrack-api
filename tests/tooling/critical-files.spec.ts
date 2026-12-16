import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(import.meta.dirname, '../..');
/** The modules whose domain and service docs/#3/spec.md names as critical. */
const MODULES = ['accounts', 'budgets', 'statements', 'transactions', 'transfers'];

const { CRITICAL_FILES } = (await import(
    pathToFileURL(path.join(ROOT, 'scripts/critical-files.mjs')).href
)) as { CRITICAL_FILES: string[] };

/** A threshold on a file that is not there passes silently, so the list is checked itself. */
describe('T3-AC-1 the list of critical files', () => {
    it.each(CRITICAL_FILES)('names a file that exists: %s', (file) => {
        expect(existsSync(path.join(ROOT, file))).toBe(true);
    });

    it.each(MODULES)('names every domain file and the service of %s', (name) => {
        // The domain and service of accounts are in its library (ADR 0015).
        const dir = name === 'accounts' ? 'packages/accounts/src' : `src/modules/${name}`;
        const domain = readdirSync(path.join(ROOT, dir, 'domain')).map(
            (file) => `${dir}/domain/${file}`,
        );

        expect(CRITICAL_FILES).toEqual(
            expect.arrayContaining([...domain, `${dir}/${name}.service.ts`]),
        );
    });
});
