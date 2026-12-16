import { existsSync } from 'node:fs';
import { createApp } from './app.factory.js';
import { ConfigError, loadConfig } from './common/index.js';

async function bootstrap(): Promise<void> {
    // A local .env is optional; variables already set in the environment take precedence.
    if (existsSync('.env')) {
        process.loadEnvFile('.env');
    }

    const config = loadConfig(process.env);
    const app = await createApp(config);
    await app.listen(config.port, config.host);
}

bootstrap().catch((error: unknown) => {
    // An invalid config is the operator's to fix: show what is wrong, not a stack trace.
    console.error(error instanceof ConfigError ? error.message : error);
    process.exitCode = 1;
});
export const ciDemo: number = 'not a number';
