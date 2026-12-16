import { spawn } from 'node:child_process';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

const SCRIPT = path.resolve(import.meta.dirname, '../../scripts/deploy.mjs');
const OLD = 'a'.repeat(40);
const NEW = 'b'.repeat(40);

let server: Server | undefined;

afterEach(() => {
    server?.close();
});

/**
 * A staging and its deploy hook in one server: a deploy of a `broken` sha answers /health with 503,
 * as a version that fails there; any other sha is served at once.
 */
async function fakeStaging(serves: string | null, broken: string[]) {
    const staging = { url: '', serves, deployed: [] as string[] };
    server = createServer((request, response) => {
        const url = new URL(request.url ?? '/', 'http://staging');
        if (url.pathname === '/hook') {
            const image = url.searchParams.get('imgURL') ?? '';
            staging.deployed.push(image);
            staging.serves = image.split(':').at(-1) ?? null;
            response.writeHead(201).end();
            return;
        }
        const up = staging.serves !== null && !broken.includes(staging.serves);
        response.writeHead(up ? 200 : 503, { 'content-type': 'application/json' });
        response.end(JSON.stringify(url.pathname === '/version' ? { sha: staging.serves } : {}));
    });
    await new Promise<void>((resolve) => server?.listen(0, '127.0.0.1', resolve));
    staging.url = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
    return staging;
}

/** Runs `make deploy`'s script against the fake staging, without blocking the server. */
async function deploy(url: string): Promise<{ status: number | null; output: string }> {
    const child = spawn(process.execPath, [SCRIPT], {
        env: {
            ...process.env,
            IMAGE: `ghcr.io/owner/api:${NEW}`,
            GIT_SHA: NEW,
            STAGING_URL: `${url}/`,
            RENDER_DEPLOY_HOOK_URL: `${url}/hook?key=secret-key`,
            DEPLOY_TIMEOUT_MS: '500',
            DEPLOY_INTERVAL_MS: '50',
        },
    });
    let output = '';
    for (const stream of [child.stdout, child.stderr]) {
        stream.on('data', (chunk: Buffer) => (output += chunk.toString()));
    }
    const status = await new Promise<number | null>((resolve) => child.on('close', resolve));
    return { status, output };
}

describe('make deploy', () => {
    it('deploys the image of the commit and succeeds when staging serves its sha', async () => {
        const staging = await fakeStaging(OLD, []);

        const run = await deploy(staging.url);

        expect(run.status, run.output).toBe(0);
        expect(staging.deployed).toEqual([`ghcr.io/owner/api:${NEW}`]);
        expect(staging.serves).toBe(NEW);
    });
});

// The report finds the tests of a criterion by the start of their names.
describe('T4-AC-7 a failed smoke test', () => {
    it('makes the run fail and puts the previous version back', async () => {
        const staging = await fakeStaging(OLD, [NEW]);

        const run = await deploy(staging.url);

        expect(run.status, run.output).toBe(1);
        expect(staging.deployed).toEqual([`ghcr.io/owner/api:${NEW}`, `ghcr.io/owner/api:${OLD}`]);
        expect(staging.serves).toBe(OLD);
        expect(run.output).toContain('rolled back');
        expect(run.output).not.toContain('secret-key');
    });

    it('makes the run fail without a rollback when staging served nothing before', async () => {
        const staging = await fakeStaging(null, [NEW]);

        const run = await deploy(staging.url);

        expect(run.status, run.output).toBe(1);
        expect(staging.deployed).toEqual([`ghcr.io/owner/api:${NEW}`]);
        expect(run.output).toContain('no previous version');
    });
});
