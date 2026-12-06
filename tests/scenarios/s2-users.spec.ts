import { SignJWT } from 'jose';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Api, expectProblem, JWT_SECRET, OWNER, startApp } from './helpers.js';

/** A token signed like ours, with the given secret, subject and expiry in seconds from now. */
async function tokenOf(secret: string, expiresInSeconds: number): Promise<string> {
    const now = Math.floor(Date.now() / 1000);
    return new SignJWT({})
        .setProtectedHeader({ alg: 'HS256' })
        .setSubject('3fa85f64-5717-4562-b3fc-2c963f66afa6')
        .setIssuedAt(now - 7200)
        .setExpirationTime(now + expiresInSeconds)
        .sign(new TextEncoder().encode(secret));
}

describe('T2-AC-1 S2 users me', () => {
    let api: Api;

    beforeAll(async () => {
        api = await startApp();
    });

    afterAll(async () => {
        await api.close();
    });

    it('answers 200 with the user, never with the password hash', async () => {
        const reply = await api.get('/users/me');
        const body = reply.json<Record<string, unknown>>();

        expect(reply.statusCode).toBe(200);
        expect(Object.keys(body).sort()).toEqual(['email', 'id']);
        expect(body.email).toBe(OWNER.email);
        expect(body.id).toMatch(/^[0-9a-f-]{36}$/);
    });

    it('answers 401 without a token', async () => {
        expectProblem(await api.get('/users/me', { token: null }), 401, 'invalid_token');
    });

    it('answers 401 for a malformed token and for another authorization scheme', async () => {
        expectProblem(await api.get('/users/me', { token: 'not-a-jwt' }), 401, 'invalid_token');
        expectProblem(
            await api.get('/users/me', {
                token: null,
                headers: { authorization: `Basic ${api.token}` },
            }),
            401,
            'invalid_token',
        );
    });

    it('answers 401 for an expired token', async () => {
        const expired = await tokenOf(JWT_SECRET, -60);

        expectProblem(await api.get('/users/me', { token: expired }), 401, 'invalid_token');
    });

    it('answers 401 for a token signed with another secret', async () => {
        const forged = await tokenOf('another-secret-0123456789abcdef0123', 3600);

        expectProblem(await api.get('/users/me', { token: forged }), 401, 'invalid_token');
    });

    it('leaves the public routes open: /health needs no token', async () => {
        expect((await api.get('/health', { token: null })).statusCode).toBe(200);
    });
});
