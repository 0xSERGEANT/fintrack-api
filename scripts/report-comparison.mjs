/**
 * T3-AC-7 of `make report`: this run must give the coverage and mutation score of the committed
 * report. Numbers can only be compared when both reports were made from a clean tree on the same
 * code; a comparison that cannot be made has not passed.
 *
 * `committed` is the text of the committed report or null, `dirty` the number of uncommitted
 * paths now, `unchanged(sha)` whether what the numbers depend on is still as in that commit, and
 * `summary` the line with the numbers of this run.
 */
export function compareWithCommitted({ committed, dirty, unchanged, summary }) {
    const fail = (detail) => ({ ok: false, detail });
    if (dirty > 0) {
        return fail(`not compared: ${String(dirty)} uncommitted paths`);
    }
    const from = /from commit `([0-9a-f]+)`/.exec(committed ?? '')?.[1];
    if (from === undefined) {
        return fail('nothing to compare with: no committed report');
    }
    if (!committed.includes('clean working tree')) {
        return fail(`nothing to compare with: the report of ${from} is not from a clean tree`);
    }
    if (!unchanged(from)) {
        return fail(`nothing to compare with: code or tests changed since ${from}`);
    }
    const ok = summary !== null && committed.includes(summary);
    return {
        ok,
        detail: `${ok ? 'same' : 'different'} coverage and score as the report of ${from}`,
    };
}
