/**
 * `make deploy`: puts IMAGE on staging and proves that it serves GIT_SHA (T4-AC-4, T4-AC-5); else
 * puts the previous version back and exits 1 (T4-AC-7). The image of a version is IMAGE with that
 * sha as its tag.
 *
 * Environment: IMAGE, GIT_SHA, STAGING_URL, RENDER_DEPLOY_HOOK_URL (a secret, never printed),
 * DEPLOY_TIMEOUT_MS (default 10 minutes), DEPLOY_INTERVAL_MS (default 10 seconds).
 */
import { setTimeout as sleep } from 'node:timers/promises';

const SHA = /^[0-9a-f]{40}$/;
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
const hook = required('RENDER_DEPLOY_HOOK_URL');
const timeoutMs = Number(process.env.DEPLOY_TIMEOUT_MS ?? 600_000);
const intervalMs = Number(process.env.DEPLOY_INTERVAL_MS ?? 10_000);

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

/** Polls until `accept` holds or the time is up; returns the last answer. */
async function poll(accept, ms) {
    const end = Date.now() + ms;
    for (;;) {
        const served = await servedSha();
        if (accept(served) || Date.now() >= end) {
            return served;
        }
        await sleep(intervalMs);
    }
}

async function deploy(version) {
    const url = new URL(hook);
    url.searchParams.set('imgURL', image.replace(/:[^:/]+$/, `:${version}`));
    const response = await fetch(url, {
        method: 'POST',
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!response.ok) {
        throw new Error(`the deploy hook answered ${response.status}`);
    }
}

/** Asks for `version` and waits until staging serves it. */
async function release(version) {
    await deploy(version);
    const served = await poll((current) => current === version, timeoutMs);
    if (served !== version) {
        throw new Error(
            `after ${timeoutMs / 1000} s staging does not answer /health with 200 and /version with ${version} (serves ${served ?? 'nothing'})`,
        );
    }
}

const previous = await poll((served) => served !== null, Math.min(timeoutMs, WAKE_TIMEOUT_MS));
console.log(`deploy: staging serves ${previous ?? 'nothing'}, deploying ${sha}`);

try {
    await release(sha);
    console.log(`deploy: ${staging} is healthy and /version is ${sha}`);
} catch (error) {
    process.exitCode = 1;
    console.error(`deploy: failed: ${error.message}`);
    if (previous === null || previous === sha) {
        console.error('deploy: there is no previous version to roll back to');
    } else {
        try {
            await release(previous);
            console.error(`deploy: rolled back, staging serves ${previous}`);
        } catch (rollbackError) {
            console.error(`deploy: rollback failed too: ${rollbackError.message}`);
        }
    }
}
