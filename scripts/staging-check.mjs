/**
 * `make staging-check`: reads only. Passes when the last push to main was deployed by its CI run
 * (T4-AC-4) and staging answers /health with 200 and /version with the sha of that run (T4-AC-5).
 * The result is written to reports/deploy.txt. The URL of staging is STAGING_URL, or else the
 * variable of the GitHub environment `staging`.
 */
import fs from 'node:fs';
import { gh, lastMainRun } from './gh.mjs';

const REPORT = 'reports/deploy.txt';
const lines = [];
let failed = false;

function log(line) {
    console.log(line);
    lines.push(line);
}

function check(ok, text) {
    failed ||= !ok;
    log(`${ok ? 'PASS' : 'FAIL'}  ${text}`);
}

/** The status and body of a path of staging; a sleeping service takes about a minute to wake. */
async function read(base, path) {
    const response = await fetch(`${base}${path}`, { signal: AbortSignal.timeout(120_000) });
    return { status: response.status, body: await response.text() };
}

try {
    const url = (
        process.env.STAGING_URL ?? gh(['variable', 'get', 'STAGING_URL', '--env=staging'])
    ).replace(/\/+$/, '');
    const run = lastMainRun();
    const deploy = run.jobs.find((job) => job.name.startsWith('deploy'));
    log(`staging: ${url}`);
    log(`last run of CI on main: ${run.url}, sha ${run.headSha}`);
    check(deploy?.conclusion === 'success', `its deploy job -> ${deploy?.conclusion ?? 'missing'}`);

    const health = await read(url, '/health');
    check(health.status === 200, `GET /health -> ${health.status} ${health.body}`);
    const version = await read(url, '/version');
    check(
        version.status === 200 && JSON.parse(version.body).sha === run.headSha,
        `GET /version -> ${version.status} ${version.body}`,
    );
} catch (error) {
    check(false, error.message);
}

log(`result: ${failed ? 'FAIL' : 'PASS'}`);
fs.mkdirSync('reports', { recursive: true });
fs.writeFileSync(REPORT, `${lines.join('\n')}\n`);
process.exitCode = failed ? 1 : 0;
