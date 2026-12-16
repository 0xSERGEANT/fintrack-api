/**
 * The section of `make report T=5` on performance. A report cannot measure the commits of the
 * past, so `make load`, `make profile` and `make db-analyze` are not run by it: their criteria are
 * checked against the measurements that docs/#N/measurements.json records, with the `/version` of
 * each run.
 */
import fs from 'node:fs';
import path from 'node:path';

/** `baseline` covers every scenario; `after` and `library` those that the fix can change. */
const LABELS = ['baseline', 'after', 'library'];

const fixed = (value, digits = 1) => value.toFixed(digits);

export function performanceReport({ root, docs }) {
    const data = JSON.parse(fs.readFileSync(path.join(root, docs, 'measurements.json'), 'utf8'));
    const run = (label) => data.runs.find((entry) => entry.label === label);
    const row = (label, scenario) => run(label)?.rows.find((entry) => entry.scenario === scenario);
    const before = row('baseline', data.leading);
    const after = row('after', data.leading);
    const library = row('library', data.leading);
    const spread = Math.max(before?.spread ?? 0, after?.spread ?? 0);
    const gain = before && after ? before.p95 - after.p95 : Number.NaN;
    const loadOk = LABELS.every((label) => run(label)?.rows.length > 0) && gain > spread;

    const outcome = (ok) => ({ ok, seconds: 0, output: '' });
    const results = new Map([
        ['load', outcome(loadOk)],
        ['profile', outcome(data.profiles.length > 0)],
        ['db-analyze', outcome(data.explain.every((query) => query.before && query.after))],
    ]);

    const lines = [
        '## Performance',
        '',
        `Recorded runs of \`make load\`, not repeated by this report. ${data.method}`,
        '',
        '| Run | `/version` | Scenario | p50, ms | p95, ms | p99, ms | req/s | Errors | Spread of p95, ms | p95 target, ms |',
        '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |',
        ...data.runs.flatMap(({ label, version, rows }) =>
            rows.map(
                (entry) =>
                    `| ${label} | \`${version}\` | ${entry.scenario} | ${fixed(entry.p50)} | ${fixed(entry.p95)} | ${fixed(entry.p99)} | ${fixed(entry.rate)} | ${fixed(entry.errors, 2)} % | ${fixed(entry.spread)} | ${String(data.targets[entry.scenario])} |`,
            ),
        ),
        '',
        `Leading scenario ${data.leading}: p95 ${fixed(before.p95)} ms before, ${fixed(after.p95)} ms after the fix, ${fixed(library.p95)} ms with the library; the gain of ${fixed(gain)} ms against a spread of ${fixed(spread)} ms.`,
        '',
        ...data.notes.flatMap((note) => [note, '']),
        '## CPU against waiting, and memory (`make profile`)',
        '',
        '| Run | `/version` | p95, ms | Errors | Process CPU | Event loop busy | Loop delay p99, ms | Time in PostgreSQL | RSS, MB | Heap, MB |',
        '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |',
        ...data.profiles.map(
            (p) =>
                `| ${p.label} | \`${p.version}\` | ${p.p95} | ${p.errors} | ${p.cpu} | ${p.loopBusy} | ${p.loopP99} | ${p.database} | ${p.rss} | ${p.heap} |`,
        ),
        '',
        '## EXPLAIN before and after (`make db-analyze`)',
        '',
        '| Query | Before | After |',
        '| --- | --- | --- |',
        ...data.explain.map((query) => `| ${query.query} | ${query.before} | ${query.after} |`),
        '',
    ];

    return { lines, results, ok: [...results.values()].every((result) => result.ok) };
}
