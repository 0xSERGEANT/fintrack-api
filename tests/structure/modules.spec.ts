import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(import.meta.dirname, '../..');
const SRC_DIR = path.join(ROOT, 'src');
const MODULES_DIR = path.join(SRC_DIR, 'modules');
const SHARED = ['common', 'health'];

/** Module names from the table in docs/#1/spec.md, "Modules and interaction". */
function specModules(): string[] {
    const spec = readFileSync(path.join(ROOT, 'docs/#1/spec.md'), 'utf8');
    const section = spec.slice(spec.indexOf('## Modules and interaction'));
    const table = section.slice(
        section.indexOf('| Module'),
        section.indexOf('\n\n', section.indexOf('| Module')),
    );
    return table
        .split('\n')
        .slice(2)
        .map((row) => row.split('|')[1]?.trim() ?? '')
        .filter((name) => name !== '');
}

const isDirectory = (target: string): boolean =>
    existsSync(target) && statSync(target).isDirectory();
const hasTypeScript = (dir: string): boolean =>
    isDirectory(dir) && readdirSync(dir).some((file) => file.endsWith('.ts'));

const fromSpec = specModules();
const domainModules = fromSpec.filter((name) => !SHARED.includes(name));

describe('T1-AC-4 module structure', () => {
    it('reads the module list from the spec', () => {
        expect(fromSpec).toEqual(expect.arrayContaining(SHARED));
        expect(domainModules.length).toBeGreaterThan(0);
    });

    it('holds in src only root files, modules and the shared modules of the spec', () => {
        const entries = readdirSync(SRC_DIR);
        const folders = entries.filter((name) => isDirectory(path.join(SRC_DIR, name)));
        expect([...folders].sort()).toEqual(['modules', ...SHARED].sort());
        expect(entries.filter((name) => !folders.includes(name) && !name.endsWith('.ts'))).toEqual(
            [],
        );
    });

    it('has exactly the domain modules of the spec in src/modules', () => {
        const inCode = readdirSync(MODULES_DIR).filter((name) =>
            isDirectory(path.join(MODULES_DIR, name)),
        );
        expect([...inCode].sort()).toEqual([...domainModules].sort());
    });

    it.each(domainModules)('%s has the layout of ADR 0002 with index.ts and ports', (name) => {
        const dir = path.join(MODULES_DIR, name);
        expect(existsSync(path.join(dir, 'index.ts'))).toBe(true);
        expect(hasTypeScript(path.join(dir, 'ports'))).toBe(true);
        expect(hasTypeScript(path.join(dir, 'domain'))).toBe(true);
        expect(hasTypeScript(path.join(dir, 'http'))).toBe(true);
        expect(existsSync(path.join(dir, `${name}.service.ts`))).toBe(true);
    });

    it.each(SHARED)('%s exists with index.ts', (name) => {
        expect(existsSync(path.join(SRC_DIR, name, 'index.ts'))).toBe(true);
    });
});
