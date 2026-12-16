import { spawn } from 'node:child_process';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { text } from 'node:stream/consumers';
import { afterEach, describe, expect, it } from 'vitest';

const SCRIPT = path.resolve(import.meta.dirname, '../../scripts/deploy.mjs');
const OLD = 'a'.repeat(40);
const NEW = 'b'.repeat(40);
const image = (digit: string) => `ghcr.io/owner/api@sha256:${digit.repeat(64)}`;

let server: Server | undefined;

afterEach(() => {
    server?.close();
});

/**
 * What the platform does with the new deploy: `live` it serves; `unhealthy` it goes live but
 * /health answers 503; `update_failed` the platform gives it up; `silent` the request is accepted and
 * nothing ever happens.
 */
type Outcome = 'live' | 'unhealthy' | 'update_failed' | 'silent';
interface Deploy {
    id: string;
    status: string;
    image: { ref: string };
    version: string;
}

/** A staging and the part of the Render API that `make deploy` calls, in one server. */
async function fakePlatform(serves: string | null, outcome: Outcome) {
    const previous =
        serves === null
            ? null
            : { id: 'dep-old', status: 'live', image: { ref: image('a') }, version: serves };
    const deploys: Deploy[] = previous ? [previous] : [];
    const platform = { url: '', serves, healthy: true, requests: [] as string[] };

    const goLive = (deploy: Deploy, healthy: boolean) => {
        for (const other of deploys.filter((one) => one.status === 'live')) {
            other.status = 'deactivated';
        }
        deploy.status = 'live';
        platform.serves = deploy.version;
        platform.healthy = healthy;
    };
    const create = (id: string, ref: string, version: string) => {
        const deploy = { id, status: 'created', image: { ref }, version };
        deploys.unshift(deploy);
        return deploy;
    };

    const api = async (request: IncomingMessage, url: URL, send: (body: unknown) => void) => {
        const route = `${request.method ?? ''} ${url.pathname.replace('/v1/services/srv-1', '')}`;
        const body = await text(request);
        if (request.headers.authorization !== 'Bearer secret-key') {
            throw new Error('no key');
        }
        if (request.method === 'POST') {
            platform.requests.push(`${route} ${body}`);
        }
        if (route === 'GET /deploys') {
            const live = deploys.filter((one) => one.status === 'live');
            send(live.map((deploy) => ({ deploy, cursor: deploy.id })));
        } else if (route === 'POST /deploys') {
            const { imageUrl } = JSON.parse(body) as { imageUrl: string };
            const deploy = create('dep-new', imageUrl, NEW);
            send(deploy);
            if (outcome === 'update_failed') {
                deploy.status = 'update_failed';
            } else if (outcome !== 'silent') {
                goLive(deploy, outcome === 'live');
            }
        } else if (route === 'POST /rollback') {
            const { deployId } = JSON.parse(body) as { deployId: string };
            const target = deploys.find((one) => one.id === deployId);
            const deploy = create('dep-back', target?.image.ref ?? '', target?.version ?? '');
            send(deploy);
            if (outcome !== 'silent') {
                goLive(deploy, true);
            }
        } else {
            send(deploys.find((one) => route === `GET /deploys/${one.id}`));
        }
    };

    const staging = (url: URL, response: ServerResponse) => {
        const up = platform.serves !== null && platform.healthy;
        response.writeHead(up ? 200 : 503, { 'content-type': 'application/json' });
        response.end(JSON.stringify(url.pathname === '/version' ? { sha: platform.serves } : {}));
    };

    server = createServer((request, response) => {
        const url = new URL(request.url ?? '/', 'http://staging');
        if (!url.pathname.startsWith('/v1/')) {
            staging(url, response);
            return;
        }
        api(request, url, (body) => {
            const status = request.method === 'POST' ? 201 : 200;
            response.writeHead(status, { 'content-type': 'application/json' });
            response.end(JSON.stringify(body));
        }).catch(() => response.writeHead(401).end());
    });
    await new Promise<void>((resolve) => server?.listen(0, '127.0.0.1', resolve));
    platform.url = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
    return platform;
}

/** Runs `make deploy`'s script against the fake platform, without blocking the server. */
async function deploy(url: string): Promise<{ status: number | null; output: string }> {
    const child = spawn(process.execPath, [SCRIPT], {
        env: {
            ...process.env,
            IMAGE: image('b'),
            GIT_SHA: NEW,
            STAGING_URL: `${url}/`,
            RENDER_API_URL: `${url}/v1`,
            RENDER_API_KEY: 'secret-key',
            RENDER_SERVICE_ID: 'srv-1',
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

const DEPLOY_NEW = `POST /deploys {"imageUrl":"${image('b')}"}`;
const ROLL_BACK = 'POST /rollback {"deployId":"dep-old"}';

describe('make deploy', () => {
    it('deploys the image by digest and succeeds when that deploy is live with its sha', async () => {
        const platform = await fakePlatform(OLD, 'live');

        const run = await deploy(platform.url);

        expect(run.status, run.output).toBe(0);
        expect(platform.requests).toEqual([DEPLOY_NEW]);
        expect(run.output).toContain('dep-new is live');
        expect(run.output).not.toContain('secret-key');
    });
});

// The report finds the tests of a criterion by the start of their names.
describe('T4-AC-7 a failed release', () => {
    it('rolls back to the deploy that was live and observes it', async () => {
        const platform = await fakePlatform(OLD, 'unhealthy');

        const run = await deploy(platform.url);

        expect(run.status, run.output).toBe(1);
        expect(platform.requests).toEqual([DEPLOY_NEW, ROLL_BACK]);
        expect(platform.serves).toBe(OLD);
        expect(run.output).toContain('rolled back');
    });

    it('needs no rollback when the platform gave the deploy up and serves the previous one', async () => {
        const platform = await fakePlatform(OLD, 'update_failed');

        const run = await deploy(platform.url);

        expect(run.status, run.output).toBe(1);
        expect(platform.requests).toEqual([DEPLOY_NEW]);
        expect(run.output).toContain('dep-new as update_failed');
        expect(run.output).toContain('previous version is still live');
    });

    it('does not claim a rollback that it could not observe', async () => {
        const platform = await fakePlatform(OLD, 'silent');

        const run = await deploy(platform.url);

        expect(run.status, run.output).toBe(1);
        expect(run.output).toContain('rollback is unproven');
        expect(run.output).not.toContain('rolled back');
    });

    it('is not green for a deploy that did nothing while staging already serves the sha', async () => {
        const platform = await fakePlatform(NEW, 'silent');

        const run = await deploy(platform.url);

        expect(run.status, run.output).toBe(1);
        expect(run.output).toContain('dep-new as created');
    });

    it('fails without a rollback when nothing was live before', async () => {
        const platform = await fakePlatform(null, 'unhealthy');

        const run = await deploy(platform.url);

        expect(run.status, run.output).toBe(1);
        expect(platform.requests).toEqual([DEPLOY_NEW]);
        expect(run.output).toContain('no previous deploy');
    });
});
