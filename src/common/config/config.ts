import { type DynamicModule, Global, Module } from '@nestjs/common';
import { z } from 'zod';

const LOG_LEVELS = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'] as const;

/** An origin as browsers send it: scheme, host and optional port, without a path. */
const ORIGIN = /^https?:\/\/[^/\s]+$/;

/** Environment variables the application reads; `.env.example` documents each of them. */
const envSchema = z
    .object({
        // A safe default: development-only packages, such as pino-pretty, load only when asked for.
        NODE_ENV: z.enum(['development', 'test', 'production']).default('production'),
        HOST: z.string().min(1).default('0.0.0.0'),
        PORT: z.coerce.number().int().min(1).max(65535).default(3000),
        LOG_LEVEL: z.enum(LOG_LEVELS).default('info'),
        CORS_ORIGINS: z
            .string()
            .default('')
            .transform((value) =>
                value
                    .split(',')
                    .map((origin) => origin.trim())
                    .filter((origin) => origin !== ''),
            )
            .pipe(
                z.array(
                    z.string().regex(ORIGIN, 'must be an origin such as https://app.example.com'),
                ),
            ),
        THROTTLE_LIMIT: z.coerce.number().int().min(1).default(100),
        THROTTLE_TTL_MS: z.coerce.number().int().min(1000).default(60_000),
        // memory is for the scenarios and for trying the API without Docker (docs/#2/spec.md).
        STORAGE: z.enum(['memory', 'postgres']).default('postgres'),
        DATABASE_URL: z.string().min(1).optional(),
        // Time to get a connection from the pool, and the longest a statement may run (spec).
        DB_CONNECT_TIMEOUT_MS: z.coerce.number().int().min(100).default(2000),
        DB_STATEMENT_TIMEOUT_MS: z.coerce.number().int().min(100).default(5000),
        DB_POOL_MAX: z.coerce.number().int().min(1).max(100).default(10),
        // No defaults in production: a secret or a seed password in the code would be public.
        JWT_SECRET: z.string().min(32).optional(),
        JWT_TTL_SECONDS: z.coerce.number().int().min(60).optional(),
        SEED_EMAIL: z.email().optional(),
        SEED_PASSWORD: z.string().min(8).optional(),
    })
    .superRefine((env, ctx) => {
        if (env.STORAGE === 'postgres' && env.DATABASE_URL === undefined) {
            ctx.addIssue({
                code: 'custom',
                path: ['DATABASE_URL'],
                message: 'is required when STORAGE is postgres',
            });
        }
        if (env.NODE_ENV !== 'production') {
            return;
        }
        if (env.STORAGE === 'memory') {
            ctx.addIssue({
                code: 'custom',
                path: ['STORAGE'],
                message: 'memory is refused in production, the data would be lost on restart',
            });
        }
        for (const name of PRODUCTION_REQUIRED) {
            if (env[name] === undefined) {
                ctx.addIssue({
                    code: 'custom',
                    path: [name],
                    message: 'is required in production',
                });
            }
        }
    });

const PRODUCTION_REQUIRED = [
    'JWT_SECRET',
    'JWT_TTL_SECONDS',
    'SEED_EMAIL',
    'SEED_PASSWORD',
] as const;

/** Used only outside production, so a fresh clone runs `make dev` and the tests without a .env. */
const DEVELOPMENT_DEFAULTS = {
    JWT_SECRET: 'development-only-jwt-secret-0123456789',
    JWT_TTL_SECONDS: 3600,
    SEED_EMAIL: 'owner@example.com',
    SEED_PASSWORD: 'development-password',
} as const;

type LogLevel = (typeof LOG_LEVELS)[number];

interface DatabaseConfig {
    /** Never logged or sent in a response: it holds the password. */
    readonly url: string;
    readonly connectTimeoutMs: number;
    readonly statementTimeoutMs: number;
    readonly poolMax: number;
}

export interface AppConfig {
    readonly nodeEnv: 'development' | 'test' | 'production';
    readonly host: string;
    readonly port: number;
    readonly logLevel: LogLevel;
    /** Origins allowed to call the API from a browser; empty means no cross-origin access. */
    readonly corsOrigins: readonly string[];
    /** At most `limit` requests per client in every window of `ttlMs` milliseconds. */
    readonly throttle: { readonly limit: number; readonly ttlMs: number };
    /** Where the data lives; the one user is created from `seedUser` when it is missing. */
    readonly storage: 'memory' | 'postgres';
    /** The PostgreSQL connection; present when `storage` is postgres. */
    readonly database: DatabaseConfig | null;
    readonly jwt: { readonly secret: string; readonly ttlSeconds: number };
    readonly seedUser: { readonly email: string; readonly password: string };
}

/** Injection token of the validated configuration. */
export const APP_CONFIG = Symbol('APP_CONFIG');

@Global()
@Module({})
class ConfigModule {}

/** Makes the validated configuration injectable everywhere as `APP_CONFIG`. */
export function configModule(config: AppConfig): DynamicModule {
    return {
        module: ConfigModule,
        providers: [{ provide: APP_CONFIG, useValue: config }],
        exports: [APP_CONFIG],
    };
}

export class ConfigError extends Error {
    override readonly name = 'ConfigError';
}

/** Validates the environment once at startup; an invalid value stops the app with a readable message. */
export function loadConfig(env: Readonly<Record<string, string | undefined>>): AppConfig {
    const result = envSchema.safeParse(env);
    if (!result.success) {
        throw new ConfigError(`Invalid configuration:\n${z.prettifyError(result.error)}`);
    }
    return {
        nodeEnv: result.data.NODE_ENV,
        host: result.data.HOST,
        port: result.data.PORT,
        logLevel: result.data.LOG_LEVEL,
        corsOrigins: result.data.CORS_ORIGINS,
        throttle: { limit: result.data.THROTTLE_LIMIT, ttlMs: result.data.THROTTLE_TTL_MS },
        storage: result.data.STORAGE,
        database:
            result.data.STORAGE === 'postgres' && result.data.DATABASE_URL !== undefined
                ? {
                      url: result.data.DATABASE_URL,
                      connectTimeoutMs: result.data.DB_CONNECT_TIMEOUT_MS,
                      statementTimeoutMs: result.data.DB_STATEMENT_TIMEOUT_MS,
                      poolMax: result.data.DB_POOL_MAX,
                  }
                : null,
        jwt: {
            secret: result.data.JWT_SECRET ?? DEVELOPMENT_DEFAULTS.JWT_SECRET,
            ttlSeconds: result.data.JWT_TTL_SECONDS ?? DEVELOPMENT_DEFAULTS.JWT_TTL_SECONDS,
        },
        seedUser: {
            email: result.data.SEED_EMAIL ?? DEVELOPMENT_DEFAULTS.SEED_EMAIL,
            password: result.data.SEED_PASSWORD ?? DEVELOPMENT_DEFAULTS.SEED_PASSWORD,
        },
    };
}
