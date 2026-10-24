import helmet from '@fastify/helmet';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { AppConfig } from '../config/config.js';

/**
 * Secure response headers (helmet) and CORS. Without configured origins no CORS headers are sent,
 * so browsers allow only same-origin calls.
 */
export async function applySecurity(app: NestFastifyApplication, config: AppConfig): Promise<void> {
    await app.register(helmet);
    if (config.corsOrigins.length > 0) {
        app.enableCors({ origin: [...config.corsOrigins], credentials: false });
    }
}
