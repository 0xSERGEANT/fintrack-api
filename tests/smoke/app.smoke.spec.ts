import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.factory.js';
import { ConfigError, loadConfig, type ProblemDetails } from '../../src/common/index.js';

const ID = '3fa85f64-5717-4562-b3fc-2c963f66afa6';
const AT = '2026-10-21T10:00:00Z';

/**
 * One valid request per domain endpoint of the spec. In task #1 each answered 501; docs/#2/spec.md
 * replaces that: they are implemented, and without an access token each answers 401.
 */
const DOMAIN_REQUESTS: { method: 'GET' | 'POST' | 'PUT'; url: string; payload?: object }[] = [
    {
        method: 'POST',
        url: '/auth/login',
        payload: { email: 'me@example.com', password: 'secret' },
    },
    { method: 'GET', url: '/users/me' },
    { method: 'GET', url: '/accounts' },
    { method: 'POST', url: '/accounts', payload: { name: 'Cash', currency: 'UAH' } },
    { method: 'POST', url: `/accounts/${ID}/archive` },
    { method: 'GET', url: '/categories' },
    { method: 'POST', url: '/categories', payload: { name: 'Food', kind: 'expense' } },
    { method: 'GET', url: `/transactions?accountId=${ID}` },
    {
        method: 'POST',
        url: '/transactions',
        payload: { accountId: ID, categoryId: ID, amountMinor: '1250', occurredAt: AT },
    },
    { method: 'GET', url: '/transfers' },
    {
        method: 'POST',
        url: '/transfers',
        payload: { fromAccountId: ID, toAccountId: ID, amountMinor: '500', occurredAt: AT },
    },
    {
        method: 'PUT',
        url: '/budgets',
        payload: { categoryId: ID, month: '2026-10', limitMinor: '100000', currency: 'UAH' },
    },
    { method: 'GET', url: '/budgets/2026-10' },
    {
        method: 'GET',
        url: `/statements?accountId=${ID}&from=2026-10-01T00:00:00Z&to=2026-11-01T00:00:00Z`,
    },
];

const PROBLEM_JSON = /^application\/problem\+json/;

/** What production needs and the code does not default (test values). */
const PRODUCTION_SECRETS = {
    JWT_SECRET: 'production-test-secret-0123456789abcdef',
    JWT_TTL_SECONDS: '3600',
    SEED_EMAIL: 'owner@example.com',
    SEED_PASSWORD: 'production-test-password',
    DATABASE_URL: 'postgresql://user:secret@127.0.0.1:5433/fintrack',
};

describe('T1-AC-5 application', () => {
    describe('configuration', () => {
        it('stops on an invalid environment with a message that names the variable', () => {
            expect(() => loadConfig({ PORT: 'abc' })).toThrow(ConfigError);
            expect(() => loadConfig({ PORT: 'abc' })).toThrow(/PORT/);
            expect(() => loadConfig({ NODE_ENV: 'staging', CORS_ORIGINS: 'example.com' })).toThrow(
                /NODE_ENV[\s\S]*CORS_ORIGINS/,
            );
        });

        it('requires the secrets in production, the default environment (docs/#2/spec.md)', () => {
            expect(() => loadConfig({})).toThrow(
                /JWT_SECRET[\s\S]*JWT_TTL_SECONDS[\s\S]*SEED_EMAIL[\s\S]*SEED_PASSWORD/,
            );
        });

        it('starts with defaults when only the secrets are set, production among them (T1-STRUCT-3)', () => {
            expect(loadConfig(PRODUCTION_SECRETS)).toMatchObject({
                nodeEnv: 'production',
                host: '0.0.0.0',
                port: 3000,
            });
        });
    });

    describe('HTTP', () => {
        let app: NestFastifyApplication;
        let token: string;

        beforeAll(async () => {
            const config = loadConfig({ NODE_ENV: 'test', LOG_LEVEL: 'silent', STORAGE: 'memory' });
            app = await createApp(config);
            await app.init();
            await app.getHttpAdapter().getInstance().ready();
            const login = await app.inject({
                method: 'POST',
                url: '/auth/login',
                payload: { email: config.seedUser.email, password: config.seedUser.password },
            });
            token = login.json<{ accessToken: string }>().accessToken;
        });

        afterAll(async () => {
            await app.close();
        });

        it('starts and answers GET /health with 200 and status "ok"', async () => {
            const response = await app.inject({ method: 'GET', url: '/health' });

            expect(response.statusCode).toBe(200);
            expect(response.json<{ status: string }>()).toMatchObject({ status: 'ok' });
        });

        it('serves the OpenAPI document at /docs-json, covering every domain module', async () => {
            const response = await app.inject({ method: 'GET', url: '/docs-json' });
            const document = response.json<{ openapi: string; paths: Record<string, unknown> }>();

            expect(response.statusCode).toBe(200);
            expect(document.openapi).toMatch(/^3\./);
            expect(Object.keys(document.paths)).toEqual(
                expect.arrayContaining([
                    '/auth/login',
                    '/users/me',
                    '/accounts',
                    '/categories',
                    '/transactions',
                    '/transfers',
                    '/budgets',
                    '/statements',
                ]),
            );
        });

        it('serves the API reference UI at /docs', async () => {
            const response = await app.inject({ method: 'GET', url: '/docs' });

            expect(response.statusCode).toBe(200);
            expect(response.headers['content-type']).toMatch(/^text\/html/);
        });

        it.each(DOMAIN_REQUESTS.filter((request) => request.url !== '/auth/login'))(
            '$method $url is no longer 501: it answers 401 problem+json without a token',
            async ({ method, url, payload }) => {
                const response = await app.inject({ method, url, ...(payload ? { payload } : {}) });

                expect(response.statusCode).toBe(401);
                expect(response.headers['content-type']).toMatch(PROBLEM_JSON);
                expect(response.json<ProblemDetails>()).toMatchObject({
                    status: 401,
                    instance: url.split('?')[0],
                });
            },
        );

        it('answers an invalid body with 400 problem+json listing the invalid fields', async () => {
            const response = await app.inject({
                method: 'POST',
                url: '/accounts',
                headers: { authorization: `Bearer ${token}` },
                payload: { name: '', currency: 'uah' },
            });
            const problem = response.json<ProblemDetails>();

            expect(response.statusCode).toBe(400);
            expect(response.headers['content-type']).toMatch(PROBLEM_JSON);
            expect(problem.type).toBe('urn:fintrack:problem:validation_failed');
            expect(problem.errors?.map((error) => error.path)).toEqual(['name', 'currency']);
        });

        it('answers an unknown route with 404 problem+json', async () => {
            const response = await app.inject({ method: 'GET', url: '/no-such-route' });

            expect(response.statusCode).toBe(404);
            expect(response.headers['content-type']).toMatch(PROBLEM_JSON);
        });

        it('sends the secure headers set by helmet', async () => {
            const response = await app.inject({ method: 'GET', url: '/health' });

            expect(response.headers['x-content-type-options']).toBe('nosniff');
            expect(response.headers['content-security-policy']).toContain("default-src 'self'");
        });
    });
});
