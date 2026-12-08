import { Writable } from 'node:stream';
import { type Params, PARAMS_PROVIDER_TOKEN } from 'nestjs-pino';
import { pino } from 'pino';
import { describe, expect, it } from 'vitest';
import { loadConfig, loggingModule, REDACTED_PATHS } from '../../src/common/index.js';

/** The options `loggingModule` hands to nestjs-pino for the given environment. */
function pinoParams(env: Record<string, string>): Params {
    const providers =
        loggingModule(loadConfig({ DATABASE_URL: 'postgresql://u:p@127.0.0.1:5433/db', ...env }))
            .providers ?? [];
    const params = providers.find(
        (provider) => typeof provider === 'object' && provider.provide === PARAMS_PROVIDER_TOKEN,
    );
    if (!params || !('useValue' in params)) {
        throw new Error('loggingModule registers no nestjs-pino params');
    }
    return params.useValue as Params;
}

/** The transport target pino would load, if any. */
function transportTarget(params: Params): unknown {
    const options = params.pinoHttp;
    return options && typeof options === 'object' && 'transport' in options
        ? (options.transport as { target?: unknown } | undefined)?.target
        : undefined;
}

/** What production needs and the code does not default (test values). */
const PRODUCTION_SECRETS = {
    JWT_SECRET: 'production-test-secret-0123456789abcdef',
    JWT_TTL_SECONDS: '3600',
    SEED_EMAIL: 'owner@example.com',
    SEED_PASSWORD: 'production-test-password',
};

describe('logging: development-only packages load only in development (T1-STRUCT-3)', () => {
    it('uses pino-pretty, a devDependency, when NODE_ENV is development', () => {
        expect(transportTarget(pinoParams({ NODE_ENV: 'development' }))).toBe('pino-pretty');
    });

    it.each([
        ['only the production secrets are set', PRODUCTION_SECRETS],
        ['NODE_ENV is production', { ...PRODUCTION_SECRETS, NODE_ENV: 'production' }],
        ['NODE_ENV is test', { NODE_ENV: 'test' }],
    ])('loads no transport when %s', (_case, env) => {
        expect(transportTarget(pinoParams(env))).toBeUndefined();
    });
});

/** Logs `object` with the application's redaction and returns the line pino wrote. */
function logLine(object: object): string {
    let line = '';
    const stream = new Writable({
        write(chunk: Buffer, _encoding, done) {
            line += chunk.toString();
            done();
        },
    });
    pino({ redact: { paths: REDACTED_PATHS, censor: '[Redacted]' } }, stream).info(object);
    return line;
}

describe('logging: credentials never reach a log line', () => {
    it.each([
        ['an Authorization header', { req: { headers: { authorization: 'Bearer SECRET' } } }],
        ['a Cookie header', { req: { headers: { cookie: 'session=SECRET' } } }],
        ['a Set-Cookie header', { res: { headers: { 'set-cookie': 'session=SECRET' } } }],
        ['a top-level password', { password: 'SECRET' }],
        ['a nested token', { user: { accessToken: 'SECRET' } }],
        ['a secret two levels deep', { a: { b: { secret: 'SECRET' } } }],
    ])('redacts %s', (_case, object) => {
        const line = logLine(object);

        expect(line).not.toContain('SECRET');
        expect(line).toContain('[Redacted]');
    });

    it('keeps values that are not secrets', () => {
        expect(logLine({ user: { email: 'me@example.com' } })).toContain('me@example.com');
    });
});
