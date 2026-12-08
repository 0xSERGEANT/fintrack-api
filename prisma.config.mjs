import { existsSync } from 'node:fs';
import { defineConfig } from 'prisma/config';

// Like the application, the Prisma CLI reads an optional local .env; variables already set in
// the environment win.
if (existsSync('.env')) {
    process.loadEnvFile('.env');
}

const url = process.env.DATABASE_URL ?? '';
// `generate` needs no database, but `migrate` without a URL would only say "Connection url is
// empty", which does not tell where to set it.
if (url === '' && process.argv.includes('migrate')) {
    throw new Error('DATABASE_URL is not set: copy it from .env.example into your .env');
}

export default defineConfig({
    schema: 'prisma/schema.prisma',
    migrations: { path: 'prisma/migrations' },
    datasource: { url },
});
