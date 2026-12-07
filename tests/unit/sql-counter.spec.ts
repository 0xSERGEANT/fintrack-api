import { APP_INTERCEPTOR } from '@nestjs/core';
import { lastValueFrom, of } from 'rxjs';
import { describe, expect, it } from 'vitest';
import { loadConfig } from '../../src/common/index.js';
import { SqlCounter, SqlCountInterceptor } from '../../src/storage/sql-counter.js';
import { StorageModule } from '../../src/storage/storage.module.js';

const DATABASE_URL = 'postgresql://user:secret@127.0.0.1:5433/fintrack';
const PRODUCTION = {
    NODE_ENV: 'production',
    JWT_SECRET: 'production-test-secret-0123456789abcdef',
    JWT_TTL_SECONDS: '3600',
    SEED_EMAIL: 'owner@example.com',
    SEED_PASSWORD: 'production-test-password',
    DATABASE_URL,
};

/** The providers `StorageModule` registers for the environment. */
function providersOf(env: Record<string, string>): unknown[] {
    return StorageModule.register(loadConfig(env)).providers ?? [];
}

const hasCounter = (providers: unknown[]): boolean =>
    providers.some(
        (provider) =>
            typeof provider === 'object' &&
            provider !== null &&
            'provide' in provider &&
            provider.provide === APP_INTERCEPTOR &&
            'useClass' in provider &&
            provider.useClass === SqlCountInterceptor,
    );

describe('SQL counter (T2-AC-3)', () => {
    it('counts the statements of each request on its own, leaving out the transaction framing', async () => {
        const counter = new SqlCounter();
        const counted: number[] = [];
        const run = (statements: string[]) =>
            lastValueFrom(
                counter.measure(
                    () => {
                        statements.forEach((sql) => {
                            counter.record(sql);
                        });
                        return of('done');
                    },
                    (count) => {
                        counted.push(count);
                    },
                ),
            );

        await Promise.all([
            run(['BEGIN', 'SET TRANSACTION ISOLATION LEVEL SERIALIZABLE', 'SELECT 1', 'COMMIT']),
            run(['SELECT 1', 'SELECT 2', 'INSERT INTO t VALUES (1)']),
        ]);

        expect(counted.sort()).toEqual([1, 3]);
    });

    it('ignores statements outside any request', () => {
        expect(() => {
            new SqlCounter().record('SELECT 1');
        }).not.toThrow();
    });

    it('is registered outside production and not in production', () => {
        expect(hasCounter(providersOf({ NODE_ENV: 'test', DATABASE_URL }))).toBe(true);
        expect(hasCounter(providersOf(PRODUCTION))).toBe(false);
    });
});
