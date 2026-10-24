import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(import.meta.dirname, '../..');
const MODULES_DIR = path.join(ROOT, 'src/modules');

/**
 * Names that announce a change of state; a reader port must not have them. The verb is a whole
 * camelCase word, so `movementsBetween` is a query and `moveFunds` is not.
 */
const WRITE_VERBS =
    /^(?:save|add|create|insert|update|upsert|set|put|patch|delete|remove|archive|record|write|move|transfer)(?![a-z])/;

interface Method {
    readonly port: string;
    readonly name: string;
    readonly returns: string;
}

/** Every method of every exported interface in src/modules/<name>/ports/*.reader.ts. */
function readerMethods(): Method[] {
    return readdirSync(MODULES_DIR).flatMap((module) => {
        const ports = path.join(MODULES_DIR, module, 'ports');
        return readdirSync(ports)
            .filter((file) => file.endsWith('.reader.ts'))
            .flatMap((file) => {
                const source = ts.createSourceFile(
                    file,
                    readFileSync(path.join(ports, file), 'utf8'),
                    ts.ScriptTarget.Latest,
                    true,
                );
                return source.statements.filter(ts.isInterfaceDeclaration).flatMap((port) =>
                    port.members.map((member) => ({
                        port: `${module}/${file}: ${port.name.text}`,
                        name: member.name?.getText(source) ?? '',
                        returns:
                            ts.isMethodSignature(member) && member.type
                                ? member.type.getText(source).replace(/\s+/g, '')
                                : '',
                    })),
                );
            });
    });
}

const methods = readerMethods();

describe('T1-AC-7 reader ports declare query methods only', () => {
    it('finds the reader ports of the spec', () => {
        expect(new Set(methods.map((method) => method.port.split(':')[0])).size).toBeGreaterThan(0);
    });

    it.each(methods)('$port $name() is a query', ({ name, returns }) => {
        expect(name).not.toMatch(WRITE_VERBS);
        expect(returns).not.toBe('');
        expect(returns).not.toMatch(/^(?:void|Promise<void>)$/);
    });
});
