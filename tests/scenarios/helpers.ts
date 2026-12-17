import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { LightMyRequestResponse } from 'fastify';
import { SignJWT } from 'jose';
import { expect } from 'vitest';
import { createApp } from '../../src/app.factory.js';
import { loadConfig, type ProblemDetails } from '../../src/common/index.js';
import {
    USER_REPOSITORY,
    type UserRepository,
} from '../../src/modules/users/ports/user.repository.js';
import { databaseUrl, resetDatabase } from '../support/database.js';

/** Test values of the seeded user and of the token secret; no real credentials. */
export const OWNER = { email: 'owner@example.com', password: 'scenario-password-1' };
export const JWT_SECRET = 'scenario-jwt-secret-0123456789abcdef';

/** The user that the scenarios use as "another user"; the owner is the seeded one. */
const OTHER_USER = {
    id: '3fa85f64-5717-4562-b3fc-2c963f66afa6',
    email: 'other@example.com',
    passwordHash: 'not-a-real-hash',
};

/**
 * A valid token of another user. The user is stored through the port of the users module, as the
 * seed is, so it exists on every storage: a database refuses accounts of a user it does not know.
 */
export async function tokenOfOtherUser(api: Api): Promise<string> {
    await api.app.get<UserRepository>(USER_REPOSITORY, { strict: false }).save(OTHER_USER);
    return new SignJWT({})
        .setProtectedHeader({ alg: 'HS256' })
        .setSubject(OTHER_USER.id)
        .setIssuedAt()
        .setExpirationTime('1h')
        .sign(new TextEncoder().encode(JWT_SECRET));
}

/** A page of a list answer. */
export interface PageBody<T> {
    items: T[];
    nextCursor: string | null;
}

/** The answer of a request made through Fastify's inject. */
export type Reply = LightMyRequestResponse;

interface Options {
    readonly payload?: object;
    readonly headers?: Record<string, string>;
    /** Another token, or `null` for no token; the signed-in owner's token by default. */
    readonly token?: string | null;
}

/** The application under test and a client that signs in as the seeded user. */
export class Api {
    constructor(
        readonly app: NestFastifyApplication,
        readonly token: string,
    ) {}

    get(url: string, options: Options = {}): Promise<Reply> {
        return this.send('GET', url, options);
    }

    post(url: string, payload?: object, options: Options = {}): Promise<Reply> {
        return this.send('POST', url, { ...options, ...(payload ? { payload } : {}) });
    }

    put(url: string, payload: object, options: Options = {}): Promise<Reply> {
        return this.send('PUT', url, { ...options, payload });
    }

    close(): Promise<void> {
        return this.app.close();
    }

    private async send(
        method: 'GET' | 'POST' | 'PUT',
        url: string,
        { payload, headers, token }: Options,
    ): Promise<Reply> {
        const bearer = token === undefined ? this.token : token;
        return this.app.inject({
            method,
            url,
            headers: {
                ...(bearer === null ? {} : { authorization: `Bearer ${bearer}` }),
                ...headers,
            },
            ...(payload ? { payload } : {}),
        });
    }
}

/**
 * Starts the application the way the scenarios of every storage run it: the storage comes from
 * the environment (`STORAGE`), everything else is fixed, and the owner is signed in.
 */
export async function startApp(env: Record<string, string> = {}): Promise<Api> {
    if ((env.STORAGE ?? process.env.STORAGE) === 'postgres') {
        // Files run one after the other against one database, each from a clean one.
        await resetDatabase();
    }
    return startInstance(env);
}

/** One more instance of the application, on the database as it is. */
export async function startInstance(env: Record<string, string> = {}): Promise<Api> {
    const storage = env.STORAGE ?? process.env.STORAGE ?? 'memory';
    const config = loadConfig({
        NODE_ENV: 'test',
        LOG_LEVEL: 'silent',
        // The scenarios send many requests from one client; throttling has its own scenario.
        THROTTLE_LIMIT: '100000',
        JWT_SECRET,
        SEED_EMAIL: OWNER.email,
        SEED_PASSWORD: OWNER.password,
        STORAGE: storage,
        ...(storage === 'postgres' ? { DATABASE_URL: databaseUrl() } : {}),
        ...env,
    });
    const app = await createApp(config);
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
    const login = await app.inject({ method: 'POST', url: '/auth/login', payload: OWNER });
    return new Api(app, login.json<{ accessToken: string }>().accessToken);
}

/** A problem+json answer with the status and `urn:fintrack:problem:<code>` type, and no internals. */
export function expectProblem(reply: Reply, status: number, code?: string): ProblemDetails {
    const problem = reply.json<ProblemDetails>();
    expect(reply.statusCode).toBe(status);
    expect(String(reply.headers['content-type'])).toMatch(/^application\/problem\+json/);
    expect(problem.status).toBe(status);
    if (code !== undefined) {
        expect(problem.type).toBe(`urn:fintrack:problem:${code}`);
    }
    // Neither a stack trace nor SQL may reach a client.
    expect(JSON.stringify(problem)).not.toMatch(
        /\n\s+at |node_modules|\.ts:\d+|SELECT |INSERT |SQLSTATE/i,
    );
    return problem;
}

/** The fields of an account in an answer. */
export interface AccountBody {
    id: string;
    name: string;
    currency: string;
    archivedAt: string | null;
    balance: { amountMinor: string; currency: string };
}

/** Opens an account of the owner (or of the user of `token`) and returns its ID. */
export async function openAccount(api: Api, currency = 'UAH', token?: string): Promise<string> {
    const reply = await api.post(
        '/accounts',
        { name: `${currency} account`, currency },
        token === undefined ? {} : { token },
    );
    expect(reply.statusCode).toBe(201);
    return reply.json<AccountBody>().id;
}

/** Creates a category and returns its ID. */
export async function openCategory(
    api: Api,
    kind: 'income' | 'expense',
    token?: string,
): Promise<string> {
    const reply = await api.post(
        '/categories',
        { name: `${kind} category`, kind },
        token === undefined ? {} : { token },
    );
    expect(reply.statusCode).toBe(201);
    return reply.json<{ id: string }>().id;
}

/** The balance of an account in minor units, read from the account list. */
export async function balanceOf(api: Api, accountId: string): Promise<string | undefined> {
    const page = (await api.get('/accounts?limit=100')).json<PageBody<AccountBody>>();
    return page.items.find((account) => account.id === accountId)?.balance.amountMinor;
}
