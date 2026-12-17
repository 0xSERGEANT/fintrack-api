import { describe, expect, it } from 'vitest';
import { type Patience, Turns } from '../../src/common/domain/index.js';

/** Work that writes down its start and its end, and ends when it is told to. */
function works(turns: Turns) {
    const log: string[] = [];
    const start = (name: string, keys: string[], patience?: Patience) => {
        let finish = (): void => undefined;
        const ended = new Promise<void>((resolve) => {
            finish = resolve;
        });
        const done = turns.take(
            keys,
            async () => {
                log.push(`${name} starts`);
                await ended;
                log.push(`${name} ends`);
            },
            patience,
        );
        return { finish, done };
    };
    return { log, start };
}

const settle = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));

describe('T2-AC-4 turns: work that shares a key runs one after another', () => {
    it('waits for every earlier work with one of its keys, and only for that', async () => {
        const { log, start } = works(new Turns());
        const a = start('a', ['1']);
        const b = start('b', ['2']);
        const both = start('both', ['1', '2']);
        const free = start('free', ['3']);
        const none = start('none', []);
        await settle();
        expect(log.toSorted()).toEqual(['a starts', 'b starts', 'free starts', 'none starts']);

        a.finish();
        await settle();
        expect(log.at(-1)).toBe('a ends');

        b.finish();
        await settle();
        expect(log.at(-1)).toBe('both starts');
        for (const work of [both, free, none]) work.finish();
        await Promise.all([a, b, both, free, none].map((work) => work.done));
    });

    it('does not block two works that name the same keys in another order', async () => {
        const { log, start } = works(new Turns());
        const one = start('one', ['1', '2']);
        const two = start('two', ['2', '1']);
        one.finish();
        two.finish();

        await Promise.all([one.done, two.done]);

        expect(log).toEqual(['one starts', 'one ends', 'two starts', 'two ends']);
    });

    it('runs the next work after one that failed', async () => {
        const turns = new Turns();
        const failed = turns.take(['1'], () => Promise.reject(new Error('boom')));
        const next = turns.take(['1'], () => Promise.resolve('ok'));

        await expect(failed).rejects.toThrow('boom');
        await expect(next).resolves.toBe('ok');
    });

    it('gives up when its patience ends, and the next work still waits for the first', async () => {
        const { log, start } = works(new Turns());
        const slow = start('slow', ['1']);
        const hasty = start('hasty', ['1'], { ms: 20, error: () => new Error('too late') });
        const next = start('next', ['1']);
        next.finish();

        await expect(hasty.done).rejects.toThrow('too late');
        await settle();
        expect(log).toEqual(['slow starts']);

        slow.finish();
        await next.done;
        expect(log).toEqual(['slow starts', 'slow ends', 'next starts', 'next ends']);
    });
});
