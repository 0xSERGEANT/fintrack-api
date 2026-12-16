/**
 * The local target of the load scenarios, for `make load`, `make profile` and `make db-analyze`:
 * the services of docker-compose.load.yml with the image of the working tree and its migrations.
 */
import { spawnSync } from 'node:child_process';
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

/** Runs a command; returns its output, throws with what it wrote when it fails. */
export function run(command, args, options = {}) {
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

function compose(args, files = []) {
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
