import type { NestApplicationOptions } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { AppModule } from './app.module.js';

/** Builds the application without listening, so tests can use it through Fastify inject. */
export async function createApp(
    options: NestApplicationOptions = {},
): Promise<NestFastifyApplication> {
    const app = await NestFactory.create<NestFastifyApplication>(
        AppModule,
        new FastifyAdapter(),
        options,
    );
    app.enableShutdownHooks();
    return app;
}
