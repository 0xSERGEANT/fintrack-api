/**
 * `make load`: runs the load scenarios of docs/#5/spec.md and prints p50, p95, p99, the rate,
 * errors and the spread between repeats (T5-AC-1). The data of `make seed-load` is loaded anew
 * before each run, and each run records /version of the target.
 *
 * TARGET=local (default) builds the image and starts docker-compose.load.yml; TARGET=staging needs
 * STAGING_URL, STAGING_EMAIL, STAGING_PASSWORD and STAGING_DATABASE_URL, whose data it replaces.
 * Also: SCENARIOS (default "L1 L2 L3 L4 L5 L6 MIX"), REPEATS (3), WARMUP and DURATION in seconds
 * (30, 60), RATE (requests a second: 50 local, 1 staging), LABEL (the folder of reports/load/).
 *
 * The JSON of each run is in reports/load/<label>/, with summary.txt.
 */
import fs from 'node:fs';
import path from 'node:path';
import { LOCAL, run, startLocal, stopLocal, version } from './load-env.mjs';
import { seedLoad } from './seed-load.mjs';

const K6 =
    'grafana/k6:2.4.0@sha256:d41bb79cd8de5a7ad619b53570e3712633e8bff0937010a5c6c57a4747e7a276';
const SCENARIOS = ['L1', 'L2', 'L3', 'L4', 'L5', 'L6', 'MIX'];
/** The p95 targets of the spec, in milliseconds, for the local target. */
const TARGETS = { L1: 100, L2: 100, L3: 150, L4: 150, L5: 150, L6: 500, MIX: 200 };

function required(name) {
    const value = process.env[name];
    if (value === undefined || value === '') {
        throw new Error(`${name} is not set`);
    }
    return value;
}

function number(name, fallback) {
    const value = Number(process.env[name] ?? fallback);
    if (!Number.isInteger(value) || value < 1) {
        throw new Error(`${name} must be a positive integer`);
    }
    return value;
}

function target(name) {
    if (name === 'local') {
        return { ...LOCAL, reachedAt: LOCAL.internalUrl, rate: 50 };
    }
    if (name !== 'staging') {
        throw new Error(`TARGET is local or staging, not ${name}`);
    }
    const baseUrl = required('STAGING_URL').replace(/\/+$/, '');
    return {
        baseUrl,
        reachedAt: baseUrl,
        network: undefined,
        databaseUrl: required('STAGING_DATABASE_URL'),
        email: required('STAGING_EMAIL'),
        password: required('STAGING_PASSWORD'),
        rate: 1,
    };
}

/** One run of k6 in its container; the script is its standard input. */
function k6(at, environment) {
    const variables = Object.entries(environment).flatMap(([key, value]) => [
        '--env',
        `${key}=${value}`,
    ]);
    const network = at.network ? ['--network', at.network] : [];
    const output = run(
        'docker',
        ['run', '--rm', '--interactive', ...network, K6, 'run', '--quiet', ...variables, '-'],
        { input: fs.readFileSync('scripts/load.k6.js', 'utf8') },
    );
    return JSON.parse(output.trim().split('\n').at(-1));
}

const median = (values) => values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)];
const ms = (value) => `${value.toFixed(1)} ms`;

function row(scenario, runs, duration, withTarget) {
    const of = (key) => runs.map((one) => one[key]);
    const p95 = median(of('p95'));
    const cells = [
        scenario,
        ms(median(of('p50'))),
        ms(p95),
        ms(median(of('p99'))),
        ms(Math.max(...of('p95')) - Math.min(...of('p95'))),
        (of('requests').reduce((a, b) => a + b, 0) / runs.length / duration).toFixed(1),
        `${(Math.max(...of('errors')) * 100).toFixed(2)} %`,
        String(of('dropped').reduce((a, b) => a + b, 0)),
    ];
    if (withTarget) {
        const met = p95 <= TARGETS[scenario] && Math.max(...of('errors')) === 0;
        cells.push(`${TARGETS[scenario]} ms ${met ? 'met' : 'MISSED'}`);
    }
    return cells;
}

/** Columns as wide as their longest cell. */
function table(rows) {
    const widths = rows[0].map((_, column) =>
        Math.max(...rows.map((cells) => cells[column].length)),
    );
    return rows
        .map((cells) => cells.map((cell, column) => cell.padEnd(widths[column])).join('  '))
        .join('\n');
}

async function main() {
    const name = process.env.TARGET ?? 'local';
    const at = target(name);
    const scenarios = (process.env.SCENARIOS ?? SCENARIOS.join(' ')).split(/\s+/).filter(Boolean);
    const unknown = scenarios.filter((scenario) => !SCENARIOS.includes(scenario));
    if (unknown.length > 0) {
        throw new Error(`unknown scenarios: ${unknown.join(', ')}`);
    }
    const repeats = number('REPEATS', 3);
    const warmup = number('WARMUP', 30);
    const duration = number('DURATION', 60);
    const rate = number('RATE', at.rate);
    const folder = path.join('reports', 'load', process.env.LABEL ?? name);

    if (name === 'local') {
        await startLocal();
    }
    fs.mkdirSync(folder, { recursive: true });
    const rows = [['scenario', 'p50', 'p95', 'p99', 'spread of p95', 'req/s', 'errors', 'dropped']];
    if (name === 'local') {
        rows[0].push('p95 target');
    }
    const versions = new Set();
    for (const scenario of scenarios) {
        const runs = [];
        for (let repeat = 1; repeat <= repeats; repeat += 1) {
            const sha = await version(at.baseUrl);
            versions.add(sha);
            await seedLoad(at);
            const result = k6(at, {
                BASE_URL: at.reachedAt,
                EMAIL: at.email,
                PASSWORD: at.password,
                SCENARIO: scenario,
                RATE: rate,
                WARMUP: warmup,
                DURATION: duration,
                RUN: `${Date.now()}`,
            });
            const record = {
                target: name,
                version: sha,
                scenario,
                rate,
                warmup,
                duration,
                ...result,
            };
            fs.writeFileSync(
                path.join(folder, `${scenario}-${repeat}.json`),
                `${JSON.stringify(record, null, 4)}\n`,
            );
            if (result.refused > 0) {
                throw new Error(`${scenario}: the API answered 4xx ${result.refused} times`);
            }
            console.log(
                `load: ${scenario} ${repeat}/${repeats}: p95 ${ms(result.p95)}, errors ${(result.errors * 100).toFixed(2)} %`,
            );
            runs.push(result);
        }
        rows.push(row(scenario, runs, duration, name === 'local'));
    }
    const summary = [
        `target: ${name} ${at.baseUrl}, /version ${[...versions].join(', ')}`,
        `${rate} requests/s, warm-up ${warmup} s, measured ${duration} s, ${repeats} repeats; medians of the repeats`,
        '',
        table(rows),
        '',
    ].join('\n');
    fs.writeFileSync(path.join(folder, 'summary.txt'), summary);
    console.log(`\n${summary}`);
}

try {
    await main();
} catch (error) {
    process.exitCode = 1;
    console.error(`load: ${error.message}`);
} finally {
    if ((process.env.TARGET ?? 'local') === 'local' && !process.env.KEEP) {
        stopLocal();
    }
}
