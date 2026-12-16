import { expect, it } from 'vitest';

const value: number = 'not a number';

it('is a violation of make ci-demo', () => {
    expect(value).toBe('not a number');
});
