/**
 * The local target of the load scenarios, for `make load`, `make profile` and `make db-analyze`:
 * the services of docker-compose.load.yml with the image of the working tree and its migrations.
 */
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { text } from 'node:stream/consumers';
import { setTimeout as sleep } from 'node:timers/promises';

export const LOCAL = {
    baseUrl: 'http://127.0.0.1:3100',
    /** The same application, as the other containers of the project reach it. */
    internalUrl: 'http://app:3000',
    network: 'fintrack-load_default',
    databaseUrl: 'postgresql://load:load-only@127.0.0.1:5434/load',
    email: 'owner@example.com',
    password: 'load-only-password',
};

const IMAGE = 'fintrack-api:load';
const K6 =
    'grafana/k6:2.4.0@sha256:d41bb79cd8de5a7ad619b53570e3712633e8bff0937010a5c6c57a4747e7a276';

/** Runs a command; returns its output, throws with what it wrote when it fails. */
function run(command, args, options = {}) {
    const result = spawnSync(command, args, {
        encoding: 'utf8',
        maxBuffer: 256 * 1024 * 1024,
        ...options,
    });
    if (result.status !== 0) {
        const reason = result.error?.message ?? `${result.stderr}${result.stdout}`.trim();
        throw new Error(`${command} ${args.slice(0, 3).join(' ')}: ${reason}`);
    }
    return result.stdout;
}

export function compose(args, files = []) {
    const all = ['docker-compose.load.yml', ...files].flatMap((file) => ['-f', file]);
    return run('docker', ['compose', ...all, ...args]);
}

/** The sha that a target says it runs; every result records it. */
export async function version(baseUrl) {
    const response = await fetch(`${baseUrl}/version`, { signal: AbortSignal.timeout(90_000) });
    if (!response.ok) {
        throw new Error(`${baseUrl}/version answered ${response.status}`);
    }
    return (await response.json()).sha;
}

async function healthy(baseUrl) {
    const end = Date.now() + 120_000;
    for (;;) {
        const up = await fetch(`${baseUrl}/health`).then(
            (response) => response.ok,
            () => false,
        );
        if (up) {
            return;
        }
        if (Date.now() > end) {
            throw new Error(`${baseUrl}/health does not answer 200`);
        }
        await sleep(1000);
    }
}

/** Builds the image of the working tree, starts the database, migrates it and starts the app. */
export async function startLocal(files = []) {
    const sha = run('git', ['rev-parse', 'HEAD']).trim();
    console.log(`load: building the image of ${sha.slice(0, 12)}`);
    run('docker', ['build', '--build-arg', `GIT_SHA=${sha}`, '--tag', IMAGE, '.']);
    compose(['up', '--detach', '--wait', 'db'], files);
    run(process.execPath, ['node_modules/prisma/build/index.js', 'migrate', 'deploy'], {
        env: { ...process.env, DATABASE_URL: LOCAL.databaseUrl },
    });
    compose(['up', '--detach', '--force-recreate', 'app'], files);
    await healthy(LOCAL.baseUrl);
}

export function stopLocal() {
    compose(['down', '--volumes']);
}

/** One run of scripts/load.k6.js in the container of k6; resolves to the numbers it measured. */
export async function k6(at, environment) {
    const variables = Object.entries(environment).flatMap(([key, value]) => [
        '--env',
        `${key}=${value}`,
    ]);
    const network = at.network ? ['--network', at.network] : [];
    const child = spawn('docker', [
        ...['run', '--rm', '--interactive', ...network, K6],
        ...['run', '--quiet', ...variables, '-'],
    ]);
    child.stdin.end(fs.readFileSync('scripts/load.k6.js'));
    const [output, errors, status] = await Promise.all([
        text(child.stdout),
        text(child.stderr),
        new Promise((resolve) => child.on('close', resolve)),
    ]);
    if (status !== 0) {
        throw new Error(`k6: ${errors.trim().slice(-2000)}`);
    }
    return JSON.parse(output.trim().split('\n').at(-1));
}
