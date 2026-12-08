import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.factory.js';
import { ConfigError, loadConfig } from '../../src/common/index.js';
import { BUILD_SHA } from '../../src/health/build-info.generated.js';

const DATABASE_URL = 'postgresql://user:secret@127.0.0.1:5433/fintrack';
const PRODUCTION = {
    NODE_ENV: 'production',
    JWT_SECRET: 'production-test-secret-0123456789abcdef',
    JWT_TTL_SECONDS: '3600',
    SEED_EMAIL: 'owner@example.com',
    SEED_PASSWORD: 'production-test-password',
};
const SHA = /^[0-9a-f]{40}$/;
const SCRIPT = path.resolve('scripts/write-build-info.mjs');

describe('T2-AC-7 storage default, /version and readiness', () => {
    describe('STORAGE', () => {
        it('defaults to postgres, which needs DATABASE_URL', () => {
            expect(loadConfig({ NODE_ENV: 'test', DATABASE_URL }).storage).toBe('postgres');
            expect(() => loadConfig({ NODE_ENV: 'test' })).toThrow(/DATABASE_URL/);
        });

        it('refuses memory in production, at start', () => {
            expect(() => loadConfig({ ...PRODUCTION, STORAGE: 'memory' })).toThrow(ConfigError);
            expect(() => loadConfig({ ...PRODUCTION, STORAGE: 'memory' })).toThrow(/STORAGE/);
        });

        it('allows memory outside production and postgres in production', () => {
            expect(loadConfig({ NODE_ENV: 'development', STORAGE: 'memory' }).storage).toBe(
                'memory',
            );
            expect(loadConfig({ ...PRODUCTION, DATABASE_URL }).storage).toBe('postgres');
        });
    });

    describe('GET /version', () => {
        let app: NestFastifyApplication;

        beforeAll(async () => {
            app = await createApp(
                loadConfig({ NODE_ENV: 'test', LOG_LEVEL: 'silent', STORAGE: 'memory' }),
            );
            await app.init();
            await app.getHttpAdapter().getInstance().ready();
        });

        afterAll(async () => {
            await app.close();
        });

        it('is public and returns the sha written at build time', async () => {
            const response = await app.inject({ method: 'GET', url: '/version' });

            expect(response.statusCode).toBe(200);
            expect(response.json<{ sha: string }>()).toEqual({ sha: BUILD_SHA });
            expect(BUILD_SHA).toMatch(SHA);
        });
    });

    describe('GET /health/ready on the in-memory storage', () => {
        it('is public and up, there being no database to ask', async () => {
            const app = await createApp(
                loadConfig({ NODE_ENV: 'test', LOG_LEVEL: 'silent', STORAGE: 'memory' }),
            );
            await app.init();
            await app.getHttpAdapter().getInstance().ready();

            const response = await app.inject({ method: 'GET', url: '/health/ready' });
            await app.close();

            expect(response.statusCode).toBe(200);
            expect(response.json<{ status: string }>().status).toBe('ok');
        });
    });

    describe('scripts/write-build-info.mjs', () => {
        function run(env: Record<string, string>) {
            const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'build-info-'));
            const out = path.join(dir, 'build-info.generated.ts');
            const result = spawnSync(process.execPath, [SCRIPT, '--out', out], {
                env: { ...process.env, ...env },
                encoding: 'utf8',
            });
            const written = fs.existsSync(out) ? fs.readFileSync(out, 'utf8') : null;
            fs.rmSync(dir, { recursive: true });
            return { status: result.status, stderr: result.stderr, written };
        }

        it('writes the sha of GIT_SHA, so a build without .git still knows its commit', () => {
            const sha = 'a'.repeat(40);

            const result = run({ GIT_SHA: sha });

            expect(result.status).toBe(0);
            expect(result.written).toContain(`BUILD_SHA = '${sha}'`);
        });

        it('stops, writing nothing, when the sha is not a commit sha', () => {
            const result = run({ GIT_SHA: 'not-a-sha' });

            expect(result.status).toBe(1);
            expect(result.stderr).toMatch(/GIT_SHA/);
            expect(result.written).toBeNull();
        });
    });
});
