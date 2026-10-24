import { randomUUID } from 'node:crypto';
import type { NestApplicationOptions } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module.js';
import { type AppConfig, applySecurity, setupDocs } from './common/index.js';

/**
 * Builds the application without listening, so tests can use it through Fastify inject.
 * The config is passed in, so tests choose it and never read the process environment.
 */
export async function createApp(
    config: AppConfig,
    options: NestApplicationOptions = {},
): Promise<NestFastifyApplication> {
    const app = await NestFactory.create<NestFastifyApplication>(
        AppModule.register(config),
        // Request IDs are generated here, not taken from the client, so they cannot be forged;
        // pino-http logs the same ID.
        new FastifyAdapter({ genReqId: () => randomUUID() }),
        // Startup logs wait until pino is ready, so every line goes through it.
        { bufferLogs: true, ...options },
    );
    app.useLogger(app.get(Logger));
    await applySecurity(app, config);
    setupDocs(app);
    app.enableShutdownHooks();
    return app;
}
