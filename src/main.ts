import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { PinoLogger } from 'nestjs-pino';
import { createApp } from './app.factory.js';
import { BUSINESS_PROCESS_ID, ConfigError, loadConfig } from './common/index.js';

async function bootstrap(): Promise<void> {
    // A local .env is optional; variables already set in the environment take precedence.
    if (existsSync('.env')) {
        process.loadEnvFile('.env');
    }

    const config = loadConfig(process.env);
    const app = await createApp(config);
    // The start is a process of its own: it creates the seed user, so its lines need an ID too.
    const logger = await app.resolve(PinoLogger);
    await logger.runInContext(() => app.init(), {
        bindings: { [BUSINESS_PROCESS_ID]: randomUUID() },
    });
    await app.listen(config.port, config.host);
}

bootstrap().catch((error: unknown) => {
    // An invalid config is the operator's to fix: show what is wrong, not a stack trace.
    console.error(error instanceof ConfigError ? error.message : error);
    process.exitCode = 1;
});
