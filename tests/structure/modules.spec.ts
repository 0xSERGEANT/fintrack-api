import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(import.meta.dirname, '../..');
const SRC_DIR = path.join(ROOT, 'src');
const MODULES_DIR = path.join(SRC_DIR, 'modules');
/** Folders of src/ that are not domain modules, named in docs/#1/spec.md. */
const SHARED_TASK_1 = ['common', 'health'];
/** Modules whose core is a package of the workspace (docs/#5/spec.md). */
const IN_PACKAGES = ['accounts'];

/** Module names from the first table under `heading` of a spec: "Module" is its first column. */
function specModules(spec: string, heading: string): string[] {
    const text = readFileSync(path.join(ROOT, spec), 'utf8');
    const section = text.slice(text.indexOf(heading));
    const start = section.indexOf('| Module');
    const table = section.slice(start, section.indexOf('\n\n', start));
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

const fromTask1 = specModules('docs/#1/spec.md', '## Modules and interaction');
const domainModules = fromTask1.filter((name) => !SHARED_TASK_1.includes(name));
/** Folders of src/ that docs/#2/spec.md adds next to common and health. */
const fromTask2 = specModules('docs/#2/spec.md', '## Adapters and boundaries');
const SHARED = [...SHARED_TASK_1, ...fromTask2];

describe('T1-AC-4 module structure', () => {
    it('reads the module lists from the specs of task 1 and task 2', () => {
        expect(fromTask1).toEqual(expect.arrayContaining(SHARED_TASK_1));
        expect(domainModules.length).toBeGreaterThan(0);
        expect(fromTask2.length).toBeGreaterThan(0);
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
        // The domain, service and ports of a module in IN_PACKAGES are in its library (ADR 0015).
        const core = IN_PACKAGES.includes(name) ? path.join(ROOT, 'packages', name, 'src') : dir;
        expect(existsSync(path.join(dir, 'index.ts'))).toBe(true);
        expect(hasTypeScript(path.join(core, 'ports'))).toBe(true);
        expect(hasTypeScript(path.join(core, 'domain'))).toBe(true);
        expect(hasTypeScript(path.join(dir, 'http'))).toBe(true);
        expect(existsSync(path.join(core, `${name}.service.ts`))).toBe(true);
    });

    it.each(SHARED)('%s exists with index.ts', (name) => {
        expect(existsSync(path.join(SRC_DIR, name, 'index.ts'))).toBe(true);
    });
});
