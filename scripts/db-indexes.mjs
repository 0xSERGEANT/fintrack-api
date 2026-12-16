/**
 * `make db-indexes`: builds the indexes of prisma/indexes.sql in the database of DATABASE_URL, after
 * the migrations and apart from them (ADR 0018). The image runs it in the background of its start,
 * so a build of an hour delays no release. Writes go on meanwhile (CONCURRENTLY), and an index that
 * an interrupted build left invalid is dropped and built again.
 */
import { existsSync, readFileSync } from 'node:fs';
import pg from 'pg';

if (existsSync('.env')) {
    process.loadEnvFile('.env');
}

const STATEMENT = /^CREATE INDEX CONCURRENTLY IF NOT EXISTS "(\w+)"/;
/** Any number, the same in every instance. */
const LOCK = 160_016;

const statements = readFileSync(new URL('../prisma/indexes.sql', import.meta.url), 'utf8')
    .replaceAll(/^--.*$/gm, '')
    .split(';')
    .map((statement) => statement.trim())
    .filter((statement) => statement !== '');

async function isInvalid(client, name) {
    const { rows } = await client.query(
        'SELECT 1 FROM pg_index WHERE indexrelid = to_regclass($1) AND NOT indisvalid',
        [`"${name}"`],
    );
    return rows.length > 0;
}

async function build(client) {
    // Waiting for the lock would hold a snapshot that CONCURRENTLY of the other instance waits for.
    const { rows } = await client.query('SELECT pg_try_advisory_lock($1) AS locked', [LOCK]);
    if (!rows[0].locked) {
        console.log('db-indexes: another instance is building them');
        return;
    }
    for (const statement of statements) {
        const name = STATEMENT.exec(statement)?.[1];
        if (name === undefined) {
            throw new Error(`not CREATE INDEX CONCURRENTLY IF NOT EXISTS: ${statement}`);
        }
        if (await isInvalid(client, name)) {
            await client.query(`DROP INDEX CONCURRENTLY "${name}"`);
        }
        await client.query(statement);
        console.log(`db-indexes: ${name} is ready`);
    }
}

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
try {
    await client.connect();
    await build(client);
} catch (error) {
    console.error(`db-indexes: failed: ${error.message}`);
    process.exitCode = 1;
} finally {
    await client.end();
}
