/**
 * `make db-analyze`: for each scenario of docs/#5/spec.md, the statements of one request as
 * pg_stat_statements counts them and their EXPLAIN (ANALYZE, BUFFERS), taken by auto_explain from
 * what the application itself sends, with its parameters (T5-AC-3). On the local target with the
 * data of `make seed-load`; the result is reports/db-analyze.txt.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import pg from 'pg';
import { LOCAL, startLocal, stopLocal, version } from './load-env.mjs';
import { seedLoad } from './seed-load.mjs';

const REPORT = 'reports/db-analyze.txt';
const LARGE = /Seq Scan on (transactions|transfers)\b/;
const TABLES = [
    'account_balances',
    'accounts',
    'budgets',
    'categories',
    'transactions',
    'transfers',
    'users',
];
const YEAR = 'from=2023-01-01T00:00:00.000Z&to=2024-01-01T00:00:00.000Z';
const AT = '2025-06-15T12:00:00.000Z';

let database;
const sql = async (text) => (await database.query(text)).rows;

async function call(token, path, body) {
    const response = await fetch(`${LOCAL.baseUrl}${path}`, {
        method: body ? 'POST' : 'GET',
        headers: {
            authorization: `Bearer ${token}`,
            ...(body && { 'content-type': 'application/json', 'idempotency-key': `plan-${path}` }),
        },
        body: body && JSON.stringify(body),
    });
    if (!response.ok) {
        throw new Error(`${path} answered ${response.status}`);
    }
    return response.json();
}

/** The requests of each scenario; what they need is fetched before the logging starts. */
async function scenarios(token) {
    const [account, other] = (await call(token, '/accounts')).items.map((one) => one.id);
    const categories = (await call(token, '/categories?limit=100')).items;
    const category = categories.find((one) => one.kind === 'expense').id;
    const { nextCursor } = await call(token, '/transactions');
    const own = await call(token, `/transactions?accountId=${account}`);
    return [
        ['L1 accounts with balances', [['/accounts']]],
        [
            'L2 a page of transactions, of all accounts and of one',
            [
                [`/transactions?cursor=${nextCursor}`],
                [`/transactions?accountId=${account}&cursor=${own.nextCursor}`],
            ],
        ],
        [
            'L3 record an expense',
            [
                [
                    '/transactions',
                    {
                        accountId: account,
                        categoryId: category,
                        amountMinor: '100',
                        occurredAt: AT,
                    },
                ],
            ],
        ],
        [
            'L4 transfer',
            [
                [
                    '/transfers',
                    {
                        fromAccountId: account,
                        toAccountId: other,
                        amountMinor: '100',
                        occurredAt: AT,
                    },
                ],
            ],
        ],
        ['L5 budgets of a month', [['/budgets/2023-05']]],
        ['L6 statement of a year', [[`/statements?accountId=${account}&${YEAR}`]]],
    ];
}

function databaseLog() {
    const result = spawnSync(
        'docker',
        ['compose', '-f', 'docker-compose.load.yml', 'logs', '--no-log-prefix', 'db'],
        { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 },
    );
    return `${result.stdout}${result.stderr}`;
}

/** The blocks of auto_explain: a "plan:" line and the lines that start with a tab after it. */
function plans(log) {
    const found = [];
    let block = null;
    for (const line of log.split(/\r?\n/)) {
        if (line.includes('LOG:  duration:') && line.endsWith('plan:')) {
            block = [`${/duration: [\d.]+ ms/.exec(line)[0]}`];
            found.push(block);
        } else if (block && line.startsWith('\t')) {
            block.push(line.replaceAll('\t', '    '));
        } else {
            block = null;
        }
    }
    return found.map((lines) => lines.join('\n')).filter((text) => !/pg_stat|pg_reload/.test(text));
}

async function logging(milliseconds) {
    await sql(`ALTER SYSTEM SET auto_explain.log_min_duration = ${milliseconds}`);
    await sql('SELECT pg_reload_conf()');
    await sleep(500);
}

async function analyze() {
    const sha = await version(LOCAL.baseUrl);
    await sql('CREATE EXTENSION IF NOT EXISTS pg_stat_statements');
    for (const setting of ['log_analyze', 'log_buffers']) {
        await sql(`ALTER SYSTEM SET auto_explain.${setting} = on`);
    }
    const login = await fetch(`${LOCAL.baseUrl}/auth/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: LOCAL.email, password: LOCAL.password }),
    });
    const { accessToken } = await login.json();

    const sections = [];
    const sequential = new Set();
    for (const [name, requests] of await scenarios(accessToken)) {
        const before = databaseLog().length;
        await logging(0);
        await sql('SELECT pg_stat_statements_reset()');
        for (const [path, body] of requests) {
            await call(accessToken, path, body);
        }
        const statements = await sql(
            `SELECT total_exec_time AS ms, calls, rows, regexp_replace(query, '\\s+', ' ', 'g') AS query
             FROM pg_stat_statements
             WHERE query !~* 'pg_stat|pg_reload|auto_explain' ORDER BY total_exec_time DESC`,
        );
        await logging(-1);
        const found = plans(databaseLog().slice(before));
        if (found.some((plan) => LARGE.test(plan))) {
            sequential.add(name);
        }
        sections.push(
            `== ${name}`,
            '',
            'Statements (total ms, calls, rows):',
            ...statements.map(
                (row) =>
                    `  ${row.ms.toFixed(1).padStart(8)}  ${row.calls}  ${row.rows}  ${row.query}`,
            ),
            '',
            ...found.flatMap((plan) => [plan, '']),
        );
    }

    const counts = await sql(
        TABLES.map((table) => `SELECT '${table}' AS name, count(*) AS rows FROM ${table}`).join(
            ' UNION ALL ',
        ),
    );
    const indexes = await sql(
        `SELECT relname, indexrelname, idx_scan, pg_size_pretty(pg_relation_size(indexrelid)) AS size
         FROM pg_stat_user_indexes ORDER BY relname, indexrelname`,
    );
    return [
        `make db-analyze, /version ${sha}`,
        '',
        `Rows: ${counts.map((row) => `${row.name} ${row.rows}`).join(', ')}`,
        `Seq Scan on a large table: ${[...sequential].join('; ') || 'none'}`,
        '',
        'Indexes (scans since the load, size):',
        ...indexes.map(
            (row) => `  ${row.relname}.${row.indexrelname}  ${row.idx_scan}  ${row.size}`,
        ),
        '',
        ...sections,
    ].join('\n');
}

try {
    await startLocal();
    await seedLoad(LOCAL);
    database = new pg.Client({ connectionString: LOCAL.databaseUrl });
    await database.connect();
    const report = await analyze();
    fs.mkdirSync('reports', { recursive: true });
    fs.writeFileSync(REPORT, report);
    console.log(report.split('\n== ')[0]);
    console.log(`db-analyze: the statements and plans are in ${REPORT}`);
} catch (error) {
    process.exitCode = 1;
    console.error(`db-analyze: ${error.message}`);
} finally {
    await database?.end();
    if (!process.env.KEEP) {
        stopLocal();
    }
}
