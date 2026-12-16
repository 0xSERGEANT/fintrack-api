import { describe, expect, it } from 'vitest';
import { MemoryMovementReader } from '../../src/modules/statements/adapters/memory/memory-movement.reader.js';
import { MemoryDatabase, pageByNewest } from '../../src/storage/index.js';

const AT = new Date('2026-10-21T10:00:00Z');
/** Stored in neither ascending nor descending order, so a sort meets both ways of a tie. */
const IDS = ['c', 'a', 'b'];

/**
 * Rows of one instant are ordered by ID. Scenarios create rows with random IDs, so without fixed
 * ones the branches of these comparisons are covered by chance, and branch coverage differs from
 * run to run (T3-AC-7).
 */
describe('T3-AC-7 rows of one instant have one order in every run', () => {
    it('lists the movements of a statement by ID, oldest first', async () => {
        const db = new MemoryDatabase();
        const cash = { id: 'cash', userId: 'user-1', name: 'cash', currency: 'UAH' };
        db.accounts.set(cash.id, { ...cash, archivedAt: null });
        for (const id of IDS) {
            db.transfers.set(id, {
                id,
                fromAccountId: 'card',
                toAccountId: 'cash',
                amountMinor: 1n,
                occurredAt: AT,
            });
        }

        const movements = await new MemoryMovementReader(db).movementsBetween(
            'cash',
            AT,
            new Date(AT.getTime() + 1),
        );

        expect(movements.map((movement) => movement.sourceId)).toEqual(['a', 'b', 'c']);
    });

    it('pages a list by ID, newest first', () => {
        const rows = IDS.map((id) => ({ id, occurredAt: AT }));

        const page = pageByNewest(rows, { limit: 3, after: null });

        expect(page.items.map((row) => row.id)).toEqual(['c', 'b', 'a']);
    });
});
