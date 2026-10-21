import { Writable } from 'node:stream';
import { pino } from 'pino';
import { describe, expect, it } from 'vitest';
import { REDACTED_PATHS } from '../../src/common/index.js';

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
