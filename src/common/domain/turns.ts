/** How long work waits for its turn, and what its caller gets when the turn does not come. */
export interface Patience {
    readonly ms: number;
    readonly error: () => Error;
}

/** Lets the work of this process that shares a key run one after another, in the order it came. */
export class Turns {
    private readonly last = new Map<string, Promise<void>>();

    /**
     * Runs `work` after all earlier work with any of the keys, never beside it. All keys are
     * taken in one step, so two works cannot wait for each other. Work whose patience ends does
     * not run at all.
     */
    async take<T>(
        keys: readonly string[],
        work: () => Promise<T>,
        patience?: Patience,
    ): Promise<T> {
        const earlier = Promise.all(keys.flatMap((key) => this.last.get(key) ?? [])).then(
            () => undefined,
        );
        const result = (patience === undefined ? earlier : inTime(earlier, patience)).then(work);
        // Work that gave up ends before the work it waited for, so the next one waits for both.
        const settled = Promise.allSettled([earlier, result]).then(() => {
            for (const key of keys) {
                if (this.last.get(key) === settled) {
                    this.last.delete(key);
                }
            }
        });
        for (const key of keys) {
            this.last.set(key, settled);
        }
        return result;
    }
}

async function inTime(turn: Promise<void>, { ms, error }: Patience): Promise<void> {
    let timer: NodeJS.Timeout | undefined;
    const late = new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => {
            reject(error());
        }, ms);
    });
    try {
        await Promise.race([turn, late]);
    } finally {
        clearTimeout(timer);
    }
}
