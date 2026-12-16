import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(import.meta.dirname, '../..');
const read = (file: string): string => readFileSync(path.join(ROOT, file), 'utf8');

const { default: config } = (await import(
    pathToFileURL(path.join(ROOT, 'vitest.config.js')).href
)) as { default: { test: { coverage: { exclude: string[] } } } };

/** The files of `src/` that hide code from coverage with a comment. */
const ignoring = readdirSync(path.join(ROOT, 'src'), { recursive: true, encoding: 'utf8' })
    .map((file) => `src/${file.replaceAll('\\', '/')}`)
    .filter((file) => file.endsWith('.ts') && !file.startsWith('src/storage/generated/'))
    .filter((file) => /(?:v8|c8|istanbul) ignore/.test(read(file)));

const excluded = [...config.test.coverage.exclude, ...ignoring];

/** An exclusion can turn a threshold green, so each one is written down with its reason. */
describe('T3-AC-1 every exclusion from coverage is written down', () => {
    it('finds the exclusions of the configuration and of the sources', () => {
        expect(excluded).toContain('src/main.ts');
        expect(excluded).toContain('src/storage/postgres-transaction-runner.ts');
    });

    it.each(['docs/#3/spec.md', 'standards/checks.md'])('%s names each of them', (document) => {
        const text = read(document);

        expect(excluded.filter((entry) => !text.includes(`\`${entry}\``))).toEqual([]);
    });
});
