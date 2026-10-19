import type { NestApplicationOptions } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { AppModule } from './app.module.js';
import type { AppConfig } from './common/index.js';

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
        new FastifyAdapter(),
        options,
    );
    app.enableShutdownHooks();
    return app;
}
