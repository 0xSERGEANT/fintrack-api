import { z } from 'zod';

const LOG_LEVELS = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'] as const;

/** An origin as browsers send it: scheme, host and optional port, without a path. */
const ORIGIN = /^https?:\/\/[^/\s]+$/;

/** Environment variables the application reads; `.env.example` documents each of them. */
const envSchema = z.object({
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
            z.array(z.string().regex(ORIGIN, 'must be an origin such as https://app.example.com')),
        ),
    THROTTLE_LIMIT: z.coerce.number().int().min(1).default(100),
    THROTTLE_TTL_MS: z.coerce.number().int().min(1000).default(60_000),
});

type LogLevel = (typeof LOG_LEVELS)[number];

export interface AppConfig {
    readonly nodeEnv: 'development' | 'test' | 'production';
    readonly host: string;
    readonly port: number;
    readonly logLevel: LogLevel;
    /** Origins allowed to call the API from a browser; empty means no cross-origin access. */
    readonly corsOrigins: readonly string[];
    /** At most `limit` requests per client in every window of `ttlMs` milliseconds. */
    readonly throttle: { readonly limit: number; readonly ttlMs: number };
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
    };
}
