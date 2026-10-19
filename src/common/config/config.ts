import { z } from 'zod';

const LOG_LEVELS = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'] as const;

/** Environment variables the application reads; `.env.example` documents each of them. */
const envSchema = z.object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    HOST: z.string().min(1).default('0.0.0.0'),
    PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    LOG_LEVEL: z.enum(LOG_LEVELS).default('info'),
});

export type LogLevel = (typeof LOG_LEVELS)[number];

export interface AppConfig {
    readonly nodeEnv: 'development' | 'test' | 'production';
    readonly host: string;
    readonly port: number;
    readonly logLevel: LogLevel;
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
    };
}
