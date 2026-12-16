/**
 * `make seed-load`: replaces everything that the database of DATABASE_URL holds, except the users,
 * with the data set of scripts/load-data.mjs, owned by the user SEED_EMAIL (created with
 * SEED_PASSWORD when missing, as the application does at start). One INSERT per table.
 *
 * It deletes data, so a database that is not on this machine needs SEED_LOAD_RESET=yes. A variable
 * of the environment wins over .env.
 */
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import argon2 from 'argon2';
import pg from 'pg';
import { dataSet } from './load-data.mjs';

const LOCAL = new Set(['localhost', '127.0.0.1', '[::1]']);

const snake = (name) => name.replaceAll(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);

/** Inserts the rows with one statement: a column is one array parameter. */
async function insert(client, table, types, rows) {
    const columns = Object.keys(types);
    const arrays = columns.map((column, index) => `$${index + 1}::${types[column]}[]`);
    await client.query(
        `INSERT INTO ${table} (${columns.map(snake).join(', ')}) SELECT * FROM unnest(${arrays.join(', ')})`,
        columns.map((column) => rows.map((row) => row[column])),
    );
}

async function owner(client, email, password) {
    const found = await client.query('SELECT id FROM users WHERE email = $1', [email]);
    if (found.rows[0]) {
        return found.rows[0].id;
    }
    const userId = randomUUID();
    const hash = await argon2.hash(password, { type: argon2.argon2id });
    await client.query('INSERT INTO users (id, email, password_hash) VALUES ($1, $2, $3)', [
        userId,
        email,
        hash,
    ]);
    return userId;
}

/** Loads the data set in one transaction; returns the number of rows of each table. */
export async function seedLoad({ databaseUrl, email, password }) {
    const data = dataSet();
    const client = new pg.Client({ connectionString: databaseUrl });
    await client.connect();
    try {
        await client.query('BEGIN');
        await client.query(
            // CASCADE takes the balances with the accounts, on a schema with or without them.
            'TRUNCATE idempotency_keys, budgets, transfers, transactions, categories, accounts CASCADE',
        );
        const userId = await owner(client, email.trim().toLowerCase(), password);
        const owned = (rows) => rows.map((row) => ({ ...row, userId }));
        await insert(
            client,
            'accounts',
            { id: 'uuid', userId: 'uuid', name: 'text', currency: 'text' },
            owned(data.accounts),
        );
        await insert(
            client,
            'categories',
            { id: 'uuid', userId: 'uuid', name: 'text', kind: 'text' },
            owned(data.categories),
        );
        const movement = { id: 'uuid', amountMinor: 'bigint', occurredAt: 'timestamptz' };
        await insert(
            client,
            'transactions',
            { ...movement, accountId: 'uuid', categoryId: 'uuid' },
            data.transactions,
        );
        await insert(
            client,
            'transfers',
            { ...movement, fromAccountId: 'uuid', toAccountId: 'uuid' },
            data.transfers,
        );
        await insert(
            client,
            'budgets',
            {
                id: 'uuid',
                categoryId: 'uuid',
                month: 'text',
                currency: 'text',
                limitMinor: 'bigint',
            },
            data.budgets,
        );
        await client.query('COMMIT');
        // The planner must know the sizes before the first measured request, not some time later.
        await client.query('ANALYZE');
    } finally {
        await client.end();
    }
    return Object.fromEntries(Object.entries(data).map(([table, rows]) => [table, rows.length]));
}

function required(name) {
    const value = process.env[name];
    if (value === undefined || value === '') {
        throw new Error(`${name} is not set`);
    }
    return value;
}

async function main() {
    if (existsSync('.env')) {
        process.loadEnvFile('.env');
    }
    const databaseUrl = required('DATABASE_URL');
    const { hostname } = new URL(databaseUrl);
    if (!LOCAL.has(hostname) && process.env.SEED_LOAD_RESET !== 'yes') {
        throw new Error(
            `${hostname} is not this machine; set SEED_LOAD_RESET=yes to delete its data`,
        );
    }
    const counts = await seedLoad({
        databaseUrl,
        email: required('SEED_EMAIL'),
        password: required('SEED_PASSWORD'),
    });
    console.log(
        `seed-load: ${Object.entries(counts)
            .map(([table, count]) => `${count} ${table}`)
            .join(', ')} on ${hostname}`,
    );
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
    main().catch((error) => {
        console.error(`seed-load: ${error.message}`);
        process.exitCode = 1;
    });
}
