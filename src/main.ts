import { createApp } from './app.factory.js';

const DEFAULT_PORT = 3000;

async function bootstrap(): Promise<void> {
    const app = await createApp();
    const port = Number(process.env.PORT ?? DEFAULT_PORT);
    await app.listen(port, '0.0.0.0');
}

bootstrap().catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
});
