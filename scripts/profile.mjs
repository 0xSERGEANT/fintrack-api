/**
 * `make profile`: takes a CPU profile of the local application under MIX (docs/#5/spec.md), or
 * under SCENARIO, and shows CPU against waiting, the functions with the most self time, RSS and heap (T5-AC-2).
 *
 * SCENARIO (MIX), WARMUP and DURATION in seconds (30, 60), RATE (50). The result is in reports/profile/:
 * summary.txt, and app.cpuprofile for the DevTools of a browser.
 */
import fs from 'node:fs';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import pg from 'pg';
import { compose, k6, LOCAL, startLocal, stopLocal, version } from './load-env.mjs';
import { seedLoad } from './seed-load.mjs';

const FOLDER = path.join('reports', 'profile');
const FILES = ['docker-compose.profile.yml'];
const TOP = 20;

const scenario = process.env.SCENARIO ?? 'MIX';
const warmup = Number(process.env.WARMUP ?? 30);
const duration = Number(process.env.DURATION ?? 60);
const rate = Number(process.env.RATE ?? 50);

const percent = (share) => `${(share * 100).toFixed(1)} %`;
const megabytes = (bytes) => `${(bytes / 1024 / 1024).toFixed(0)} MB`;

/** Toggles the probe of the application. */
const signal = () => compose(['kill', '--signal', 'SIGWINCH', 'app'], FILES);

async function query(sql) {
    const client = new pg.Client({ connectionString: LOCAL.databaseUrl });
    await client.connect();
    try {
        return (await client.query(sql)).rows;
    } finally {
        await client.end();
    }
}

/** The file of a frame without the folders that say nothing. */
const where = (url) =>
    url
        .replace('file:///app/', '')
        .replace(/node_modules\/\.pnpm\/[^/]+\/node_modules\//, '')
        .replace(/^$/, 'native');

/** Self time of the profile by function and by package, as shares of the whole window. */
function selfTime({ nodes, samples, timeDeltas }) {
    const time = new Map();
    samples.forEach((id, index) => time.set(id, (time.get(id) ?? 0) + timeDeltas[index]));
    const total = timeDeltas.reduce((a, b) => a + b, 0);
    const functions = new Map();
    const packages = new Map();
    const add = (map, key, value) => map.set(key, (map.get(key) ?? 0) + value);
    let idle = 0;
    for (const { id, callFrame } of nodes) {
        const spent = (time.get(id) ?? 0) / total;
        if (callFrame.functionName === '(idle)') {
            idle += spent;
            continue;
        }
        const file = where(callFrame.url);
        const name = callFrame.functionName || '(anonymous)';
        add(functions, `${name}  ${file}:${callFrame.lineNumber + 1}`, spent);
        const group = /^(?:dist\/(?:modules\/)?[^/]+|@[^/]+\/[^/]+|node:|[^/]+)/.exec(file)[0];
        add(packages, name.startsWith('(') && file === 'native' ? name : group, spent);
    }
    const top = (map, count) =>
        [...map]
            .toSorted((a, b) => b[1] - a[1])
            .slice(0, count)
            .map(([key, share]) => `  ${percent(share).padStart(7)}  ${key}`);
    return { idle, functions: top(functions, TOP), packages: top(packages, 12) };
}

async function main() {
    fs.rmSync(FOLDER, { recursive: true, force: true });
    fs.mkdirSync(FOLDER, { recursive: true });
    // The application runs as another user than the one who owns the folder.
    fs.chmodSync(FOLDER, 0o777);
    await startLocal(FILES);
    await seedLoad(LOCAL);
    const sha = await version(LOCAL.baseUrl);
    await query('CREATE EXTENSION IF NOT EXISTS pg_stat_statements');
    const load = k6(
        { network: LOCAL.network },
        {
            BASE_URL: LOCAL.internalUrl,
            EMAIL: LOCAL.email,
            PASSWORD: LOCAL.password,
            SCENARIO: scenario,
            RATE: rate,
            WARMUP: warmup,
            DURATION: duration,
            RUN: `${Date.now()}`,
        },
    );
    // A failure of k6 is reported by the await below, not as an unhandled rejection before it.
    load.catch(() => {});
    await sleep((warmup + 2) * 1000);
    await query('SELECT pg_stat_statements_reset()');
    signal();
    await sleep(Math.max(1, duration - 4) * 1000);
    signal();
    const [database] = await query(
        `SELECT sum(total_exec_time) AS ms, sum(calls) AS calls FROM pg_stat_statements
         WHERE query NOT ILIKE '%pg_stat_statements%'`,
    );
    const statements = await query(
        `SELECT total_exec_time AS ms, calls, left(regexp_replace(query, '\\s+', ' ', 'g'), 110) AS query
         FROM pg_stat_statements ORDER BY total_exec_time DESC LIMIT 5`,
    );
    const measured = await load;

    const read = (name) => JSON.parse(fs.readFileSync(path.join(FOLDER, name), 'utf8'));
    const process_ = read('process.json');
    const profile = selfTime(read('app.cpuprofile'));
    const range = (key) => {
        const values = process_.memory.map((sample) => sample[key]);
        return `${megabytes(Math.min(...values))} to ${megabytes(Math.max(...values))}`;
    };
    const { seconds, cpuSeconds, eventLoopDelayMs: delay } = process_;
    const summary = [
        `${scenario} at ${rate} requests/s on the local target, /version ${sha}`,
        `profiled ${seconds.toFixed(0)} s; k6: p95 ${measured.p95.toFixed(0)} ms, errors ${percent(measured.errors)}`,
        '',
        'CPU against waiting',
        `  process CPU        ${cpuSeconds.toFixed(1)} s, ${percent(cpuSeconds / seconds)} of one CPU`,
        `  event loop busy    ${percent(process_.eventLoopUtilization)}`,
        `  event loop delay   p50 ${delay.p50.toFixed(1)} ms, p99 ${delay.p99.toFixed(1)} ms, max ${delay.max.toFixed(1)} ms`,
        `  time in PostgreSQL ${(database.ms / 1000).toFixed(1)} s of ${database.calls} statements, ${percent(database.ms / 1000 / seconds)} of the window`,
        `  profile idle       ${percent(profile.idle)}`,
        '',
        'Memory',
        `  RSS  ${range('rss')}`,
        `  heap ${range('heapUsed')}`,
        '',
        'Statements with the most time in PostgreSQL',
        ...statements.map(
            (row) => `  ${(row.ms / 1000).toFixed(1).padStart(6)} s  ${row.calls} x  ${row.query}`,
        ),
        '',
        'Self time by package (share of the window)',
        ...profile.packages,
        '',
        'Self time by function',
        ...profile.functions,
        '',
    ].join('\n');
    fs.writeFileSync(path.join(FOLDER, 'summary.txt'), summary);
    console.log(summary);
}

try {
    await main();
} catch (error) {
    process.exitCode = 1;
    console.error(`profile: ${error.message}`);
} finally {
    if (!process.env.KEEP) {
        stopLocal();
    }
}
