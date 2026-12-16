import { expect, it } from 'vitest';

const value = 1;

it('is a violation of make ci-demo', () => {
    expect(value).toBe(2);
});
