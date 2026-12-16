import { describe, expect, it } from 'vitest';
import { dataSet, FROM, TO } from '../../scripts/load-data.mjs';

describe('make seed-load', () => {
    it('generates the same rows on every run', () => {
        expect(dataSet()).toEqual(dataSet());
    });

    it('generates the sizes of the spec, with unique IDs and movements inside the period', () => {
        const data = dataSet();

        expect(data.accounts).toHaveLength(5);
        expect(data.categories).toHaveLength(20);
        expect(data.transactions).toHaveLength(50_000);
        expect(data.transfers).toHaveLength(2_000);
        const ids = Object.values(data).flatMap((rows) => rows.map((row) => row.id));
        expect(new Set(ids).size).toBe(ids.length);
        const outside = data.transactions.filter((row) => {
            const at = Date.parse(row.occurredAt);
            return at < FROM || at >= TO;
        });
        expect(outside).toHaveLength(0);
        expect(data.transfers.filter((row) => row.fromAccountId === row.toAccountId)).toHaveLength(
            0,
        );
    });
});
