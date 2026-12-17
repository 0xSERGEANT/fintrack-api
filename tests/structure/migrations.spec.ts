import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const MIGRATIONS = path.resolve(import.meta.dirname, '../../prisma/migrations');

const migrations = readdirSync(MIGRATIONS, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map(({ name }): [string, string] => [
        name,
        readFileSync(path.join(MIGRATIONS, name, 'migration.sql'), 'utf8').replaceAll(
            /--.*$/gm,
            '',
        ),
    ]);

/**
 * Fills its new table in the transaction that creates the triggers on the movements, so that no
 * movement is missed or counted twice (ADR 0016).
 */
const FILLS_ITS_TABLE = '20261216000000_account_balances';

/** The tables that `pattern`, with the name in its first group, finds in the SQL. */
const tables = (sql: string, pattern: RegExp): string[] =>
    [...sql.matchAll(pattern)].map((match) => match[1] ?? '');

/** Migrations run at the start of the container, so they must be quick (ADR 0018). */
describe('T4-AC-8 migrations change the structure only', () => {
    it.each(migrations)('%s builds no index on a table that may hold data', (_name, sql) => {
        const created = tables(sql, /CREATE TABLE "(\w+)"/g);
        const indexed = tables(sql, /CREATE (?:UNIQUE )?INDEX .*? ON "(\w+)"/g);

        expect(indexed.filter((table) => !created.includes(table))).toEqual([]);
    });

    // The body of a function changes data when it is called later, not when the migration runs.
    it.each(migrations.filter(([name]) => name !== FILLS_ITS_TABLE))(
        '%s updates no data',
        (_name, sql) => {
            expect(sql.replaceAll(/CREATE FUNCTION[^$]*\$\$[^$]*\$\$/g, '')).not.toMatch(
                /^\s*(INSERT|UPDATE|DELETE|MERGE|COPY)\b/im,
            );
        },
    );
});
