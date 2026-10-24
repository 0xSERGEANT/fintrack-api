import { type DynamicModule, RequestMethod } from '@nestjs/common';
import { LoggerModule } from 'nestjs-pino';
import type { AppConfig } from '../config/config.js';

const SECRET_KEYS = ['password', 'passwordHash', 'token', 'accessToken', 'refreshToken', 'secret'];

/**
 * Values that never reach a log line: credentials in headers, and secret keys in any logged object.
 * pino has no recursive wildcard, so secret keys are redacted up to two levels deep. Request and
 * response bodies are not logged at all.
 */
export const REDACTED_PATHS = [
    'req.headers.authorization',
    'req.headers.cookie',
    'res.headers["set-cookie"]',
    ...SECRET_KEYS.flatMap((key) => [key, `*.${key}`, `*.*.${key}`]),
];

/** Structured JSON logs through pino; readable single-line logs in development. */
export function loggingModule(config: AppConfig): DynamicModule {
    return LoggerModule.forRoot({
        pinoHttp: {
            level: config.logLevel,
            redact: { paths: REDACTED_PATHS, censor: '[Redacted]' },
            transport:
                config.nodeEnv === 'development'
                    ? { target: 'pino-pretty', options: { singleLine: true } }
                    : undefined,
        },
        // Health probes run every few seconds and would drown the request log.
        exclude: [{ method: RequestMethod.ALL, path: 'health' }],
    });
}
