import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.factory.js';
import { loadConfig } from '../../src/common/index.js';

describe('smoke: application', () => {
    let app: NestFastifyApplication;

    beforeAll(async () => {
        app = await createApp(loadConfig({ NODE_ENV: 'test', LOG_LEVEL: 'silent' }));
        await app.init();
        await app.getHttpAdapter().getInstance().ready();
    });

    afterAll(async () => {
        await app.close();
    });

    it('starts and answers GET /health with 200 and status "ok"', async () => {
        const response = await app.inject({ method: 'GET', url: '/health' });

        expect(response.statusCode).toBe(200);
        expect(response.json<{ status: string }>()).toMatchObject({ status: 'ok' });
    });
});
