import { type DynamicModule, RequestMethod } from '@nestjs/common';
import { LoggerModule } from 'nestjs-pino';
import type { AppConfig } from '../config/config.js';

/** The field of a log line that names the request, or the start, that caused it. */
export const BUSINESS_PROCESS_ID = 'businessProcessId';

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

/**
 * Structured JSON logs through pino; readable single-line logs in development. nestjs-pino keeps a
 * logger per request in an AsyncLocalStorage, and every Nest `Logger` writes through it, so each
 * line of a request, the database's included, carries its ID without passing it on (ADR 0015).
 */
export function loggingModule(config: AppConfig): DynamicModule {
    return LoggerModule.forRoot({
        pinoHttp: {
            level: config.logLevel,
            // The lines of a request carry its ID only; the request itself is on the last of them.
            quietReqLogger: true,
            customAttributeKeys: { reqId: BUSINESS_PROCESS_ID },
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
