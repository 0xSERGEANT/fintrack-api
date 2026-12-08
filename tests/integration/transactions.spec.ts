import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { type Ports, postgresStorage } from '../support/port-adapters.js';

/**
 * What only a real database gives, so it is not part of the contract of both storages: a use case
 * that fails leaves nothing behind. Serialization failures and retries are in retries.spec.ts.
 */
describe('T3-AC-4 transactions on PostgreSQL', () => {
    const storage = postgresStorage();
    let ports: Ports;

    const user = {
        id: '00000000-0000-4000-8000-000000000001',
        email: 'owner@example.com',
        passwordHash: 'hash',
    };
    const record = { key: 'key-1', requestHash: 'hash', statusCode: 201, response: {} };
    const failure = new Error('the use case fails after its writes');

    beforeEach(async () => {
        ports = await storage.empty();
    });

    afterAll(async () => {
        await storage.close();
    });

    it('rolls back every write of a use case that fails', async () => {
        const run = ports.runner.run(async () => {
            await ports.users.save(user);
            await ports.idempotency.save(record);
            throw failure;
        });

        await expect(run).rejects.toBe(failure);
        expect(await ports.users.findById(user.id)).toBeNull();
        expect(await ports.idempotency.find(record.key)).toBeNull();
    });

    it('makes a nested run part of the outer transaction', async () => {
        const run = ports.runner.run(async () => {
            await ports.runner.run(() => ports.users.save(user));
            throw failure;
        });

        await expect(run).rejects.toBe(failure);
        expect(await ports.users.findById(user.id)).toBeNull();
    });

    it('shows the writes of a use case to others only once it has committed', async () => {
        let release = (): void => undefined;
        const held = new Promise<void>((resolve) => {
            release = resolve;
        });
        let written = (): void => undefined;
        const saved = new Promise<void>((resolve) => {
            written = resolve;
        });

        const run = ports.runner.run(async () => {
            await ports.users.save(user);
            written();
            await held;
        });
        await saved;
        // Called outside the use case, so it reads through the pool, not the transaction.
        const seenOutside = await ports.users.findById(user.id);
        release();
        await run;

        expect(seenOutside).toBeNull();
        expect(await ports.users.findById(user.id)).toEqual(user);
    });
});
