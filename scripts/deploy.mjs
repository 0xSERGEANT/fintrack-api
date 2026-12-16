/**
 * `make deploy`: puts IMAGE, a reference by digest, on staging through the API of Render and proves
 * the release: the platform reports that very deploy live, /health is 200 and /version is GIT_SHA
 * (T4-AC-4, T4-AC-5). Else it leaves or restores the deploy that was live, says which of the two it
 * observed, and exits 1 (T4-AC-7).
 *
 * Environment: IMAGE, GIT_SHA, STAGING_URL, RENDER_SERVICE_ID, RENDER_API_KEY (a secret, never
 * printed), RENDER_API_URL, DEPLOY_TIMEOUT_MS (default 10 minutes), DEPLOY_INTERVAL_MS (default
 * 10 seconds).
 */
import { setTimeout as sleep } from 'node:timers/promises';

const SHA = /^[0-9a-f]{40}$/;
/** The statuses of a deploy that will not change by itself into `live`. */
const FAILED = ['build_failed', 'update_failed', 'canceled', 'pre_deploy_failed', 'deactivated'];
/** A sleeping free service takes about a minute to wake (ADR 0014). */
const REQUEST_TIMEOUT_MS = 90_000;
const WAKE_TIMEOUT_MS = 120_000;

function required(name) {
    const value = process.env[name];
    if (value === undefined || value === '') {
        console.error(`deploy: ${name} is not set`);
        process.exit(1);
    }
    return value;
}

const image = required('IMAGE');
const sha = required('GIT_SHA');
const staging = required('STAGING_URL').replace(/\/+$/, '');
const service = `${process.env.RENDER_API_URL ?? 'https://api.render.com/v1'}/services/${required('RENDER_SERVICE_ID')}`;
const key = required('RENDER_API_KEY');
const timeoutMs = Number(process.env.DEPLOY_TIMEOUT_MS ?? 600_000);
const intervalMs = Number(process.env.DEPLOY_INTERVAL_MS ?? 10_000);

/** A call of the API of the service; a body makes it a POST. */
async function api(path, body) {
    const response = await fetch(`${service}${path}`, {
        method: body ? 'POST' : 'GET',
        headers: {
            accept: 'application/json',
            authorization: `Bearer ${key}`,
            ...(body && { 'content-type': 'application/json' }),
        },
        body: body && JSON.stringify(body),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!response.ok) {
        throw new Error(`Render answered ${response.status} to ${path}`);
    }
    // 202, a queued deploy, has no body.
    return response.status === 202 ? null : response.json();
}

async function liveDeploy() {
    const [first] = await api('/deploys?status=live&limit=1');
    return first?.deploy ?? null;
}

function get(path) {
    return fetch(`${staging}${path}`, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
}

/** The sha that staging serves while /health is 200, or null. */
async function servedSha() {
    try {
        if ((await get('/health')).status !== 200) {
            return null;
        }
        const body = await (await get('/version')).json();
        return SHA.test(body.sha) ? body.sha : null;
    } catch {
        return null;
    }
}

/** Calls `read` until `accept` holds or the time is up; returns the last answer. */
async function poll(read, accept, ms = timeoutMs) {
    const end = Date.now() + ms;
    for (;;) {
        const value = await read();
        if (accept(value) || Date.now() >= end) {
            return value;
        }
        await sleep(intervalMs);
    }
}

/** Waits until the platform settles the deploy; one failed request does not end the wait. */
function settled(id) {
    let status = 'unknown';
    return poll(
        async () => {
            status = await api(`/deploys/${id}`).then(
                (deploy) => deploy.status,
                () => status,
            );
            return status;
        },
        (current) => current === 'live' || FAILED.includes(current),
    );
}

/** Asks for the image; the id of the deploy, also of one that the platform queued. */
async function start(path, body) {
    const since = new Date().toISOString();
    const created = await api(path, body);
    if (created) {
        return created.id;
    }
    const queued = await poll(
        async () => {
            const list = await api(`/deploys?createdAfter=${since}`);
            return list.find(({ deploy }) => deploy.image?.ref === body.imageUrl)?.deploy;
        },
        (deploy) => deploy !== undefined,
    );
    if (!queued) {
        throw new Error('the platform queued the deploy and never listed it');
    }
    return queued.id;
}

/** Waits until the platform reports the deploy live and staging serves `version`. */
async function observe(id, accept) {
    const status = await settled(id);
    if (status !== 'live') {
        const error = new Error(`the platform reports the deploy ${id} as ${status}`);
        error.status = status;
        throw error;
    }
    const served = await poll(servedSha, accept);
    if (!accept(served)) {
        throw new Error(
            `the deploy ${id} is live, but staging serves ${served ?? 'nothing'} (/health, /version)`,
        );
    }
    return served;
}

const previous = await liveDeploy();
const previousSha = await poll(
    servedSha,
    (served) => served !== null,
    Math.min(timeoutMs, WAKE_TIMEOUT_MS),
);
console.log(
    `deploy: staging serves ${previousSha ?? 'nothing'} (${previous?.id ?? 'no live deploy'}), deploying ${sha}`,
);
const restored = (served) => served !== null && (previousSha === null || served === previousSha);

/** After a failed release: leaves the previous deploy if it is still live, else rolls back to it. */
async function restore(failure) {
    if (previous === null) {
        console.error('deploy: there is no previous deploy to roll back to');
        return;
    }
    // A deploy that the platform gave up cannot arrive later; any other one still can.
    if (FAILED.includes(failure.status) && (await liveDeploy())?.id === previous.id) {
        const served = await poll(servedSha, restored);
        if (restored(served)) {
            console.error(
                `deploy: the previous version is still live (${previous.id}), /version ${served}`,
            );
            return;
        }
    }
    const id = await start('/rollback', { deployId: previous.id });
    const served = await observe(id, restored);
    console.error(`deploy: rolled back, the deploy ${id} is live, /version ${served}`);
}

try {
    const id = await start('/deploys', { imageUrl: image });
    await observe(id, (served) => served === sha);
    console.log(`deploy: ${id} is live, ${staging} is healthy and /version is ${sha}`);
} catch (error) {
    process.exitCode = 1;
    console.error(`deploy: failed: ${error.message}`);
    try {
        await restore(error);
    } catch (restoreError) {
        console.error(`deploy: the rollback is unproven: ${restoreError.message}`);
    }
}
