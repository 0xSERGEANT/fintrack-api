import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Api, expectProblem, OWNER, startApp } from './helpers.js';

describe('T2-AC-1 S1 auth login', () => {
    let api: Api;

    beforeAll(async () => {
        api = await startApp();
    });

    afterAll(async () => {
        await api.close();
    });

    it('answers 200 with an access token that expires in the future and works', async () => {
        const reply = await api.post('/auth/login', OWNER, { token: null });
        const body = reply.json<{ accessToken: string; expiresAt: string }>();

        expect(reply.statusCode).toBe(200);
        expect(body.accessToken.split('.')).toHaveLength(3);
        expect(new Date(body.expiresAt).getTime()).toBeGreaterThan(Date.now());
        expect((await api.get('/users/me', { token: body.accessToken })).statusCode).toBe(200);
    });

    it('treats the email case-insensitively', async () => {
        const reply = await api.post(
            '/auth/login',
            { email: OWNER.email.toUpperCase(), password: OWNER.password },
            { token: null },
        );

        expect(reply.statusCode).toBe(200);
    });

    it.each([
        ['an invalid email', { email: 'not-an-email', password: 'x' }],
        ['a missing password', { email: OWNER.email }],
        ['an empty password', { email: OWNER.email, password: '' }],
    ])('answers 400 for %s', async (_name, payload) => {
        const problem = expectProblem(
            await api.post('/auth/login', payload, { token: null }),
            400,
            'validation_failed',
        );

        expect(problem.errors?.length).toBeGreaterThan(0);
    });

    it('answers 401 for a wrong password and for an unknown email in the same way', async () => {
        const wrongPassword = expectProblem(
            await api.post(
                '/auth/login',
                { email: OWNER.email, password: 'wrong' },
                { token: null },
            ),
            401,
            'invalid_credentials',
        );
        const unknownEmail = expectProblem(
            await api.post(
                '/auth/login',
                { email: 'nobody@example.com', password: OWNER.password },
                { token: null },
            ),
            401,
            'invalid_credentials',
        );

        expect(unknownEmail).toEqual(wrongPassword);
    });
});
