import { describe, expect, it } from 'vitest';

describe('T3-AC-6 bounds of Money', () => {
    // Imported inside the test, with no static import in this file: a bound that cannot even be
    // computed fails a test. Otherwise only files fail to load, and mutation testing reports an
    // error or a timeout, whichever comes first, so the score differs from run to run.
    it('are those of a PostgreSQL BIGINT', async () => {
        const { MIN_MINOR, MAX_MINOR } = await import('../../src/common/domain/money.js');

        expect([MIN_MINOR, MAX_MINOR]).toEqual([-9223372036854775808n, 9223372036854775807n]);
    });
});
