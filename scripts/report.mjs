/**
 * Writes docs/#N/report.md: `make report T=N`.
 *
 * Runs every prerequisite of `make verify` one by one (and of `make verify-db`, when the spec has
 * criteria that need the database), counts the tests from the JSON report of each Vitest run, and
 * maps every acceptance criterion of docs/#N/spec.md to the result of the check its "Verified by"
 * line names: a test by its ID, a make target by running it. The demos in the report are the
 * `make <name>-demo` targets that the criteria name. Only that report is
 * written; the reports of other tasks stay as they are. The exit code is non-zero if any check
 * failed, but the report is written either way.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import prettier from 'prettier';

const task = process.argv[2] ?? '';
if (!/^[1-9]\d*$/.test(task)) {
    console.error('usage: make report T=<task number>');
    process.exit(2);
}

const ROOT = git(['rev-parse', '--show-toplevel']);
const DOCS = `docs/#${task}`;
const REPORT = path.join(ROOT, DOCS, 'report.md');
// The make targets that run Vitest; each writes its own JSON report, so their results stay apart.
const VITEST_TARGETS = ['test', 'scenarios', 'scenarios-db', 'test-db'];
const vitestJson = (target) => `reports/vitest-${target}.json`;

function git(args) {
    return spawnSync('git', args, { cwd: process.cwd(), encoding: 'utf8' }).stdout.trim();
}

/** Runs a make target and measures it; output is kept for the console only. */
function make(target, env = {}) {
    const started = Date.now();
    console.log(`report: make ${target}`);
    const flags = VITEST_TARGETS.includes(target)
        ? {
              VITEST_FLAGS: `--reporter=default --reporter=json --outputFile.json=${vitestJson(target)}`,
          }
        : {};
    const result = spawnSync('make', [target], {
        cwd: ROOT,
        encoding: 'utf8',
        env: { ...process.env, ...flags, ...env },
    });
    return {
        ok: result.status === 0,
        seconds: Math.round((Date.now() - started) / 1000),
        output: `${result.stdout ?? ''}${result.stderr ?? ''}`,
    };
}

const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const mark = (ok) => (ok ? 'PASS' : 'FAIL');
const cell = (text) => text.replaceAll('|', '\\|').replaceAll('\n', ' ');

// --- Source ------------------------------------------------------------------------------------

const sha = git(['rev-parse', '--short', 'HEAD']);
const date = git(['log', '-1', '--format=%cI']);
const dirty = git(['status', '--porcelain'])
    .split('\n')
    .filter((line) => line.trim() !== '' && !line.endsWith(` ${DOCS}/report.md`)).length;

// --- make verify, step by step ----------------------------------------------------------------

const targetsOf = (name) => {
    const line = new RegExp(`^${name}:([^#\n]*)(?:##|$)`, 'm').exec(read('Makefile'));
    return line ? line[1].trim().split(/\s+/).filter(Boolean) : null;
};
const steps = targetsOf('verify') ?? [];
const results = new Map();
for (const step of steps) {
    results.set(step, make(step));
}
results.set('verify', {
    ok: steps.every((step) => results.get(step).ok),
    seconds: steps.reduce((sum, step) => sum + results.get(step).seconds, 0),
});

// `make verify-db` joins the report when the spec of the task has criteria that need the database.
const spec = read(`${DOCS}/spec.md`);
const dbSteps = targetsOf('verify-db') ?? [];
const needsDatabase = dbSteps.some((step) => spec.includes(`\`make ${step}\``));
const stepsDb = needsDatabase ? dbSteps : [];
for (const step of stepsDb) {
    if (!results.has(step)) {
        results.set(step, make(step));
    }
}
if (needsDatabase) {
    results.set('verify-db', {
        ok: stepsDb.every((step) => results.get(step).ok),
        seconds: stepsDb.reduce((sum, step) => sum + results.get(step).seconds, 0),
    });
}

// --- Tests -------------------------------------------------------------------------------------

// The runs of Vitest that happened, each with its own JSON report. Tests that were skipped do
// not count.
const runs = VITEST_TARGETS.filter(
    (target) => results.has(target) && fs.existsSync(path.join(ROOT, vitestJson(target))),
).map((target) => {
    const json = JSON.parse(read(vitestJson(target)));
    const cases = json.testResults.flatMap((file) =>
        file.assertionResults
            .filter((test) => test.status === 'passed' || test.status === 'failed')
            .map((test) => ({
                file: path.relative(ROOT, file.name).replaceAll('\\', '/'),
                name: [...test.ancestorTitles, test.title].join(' '),
                passed: test.status === 'passed',
            })),
    );
    return { target, cases };
});
const testCases = runs.flatMap((run) => run.cases);
const folderRows = runs.flatMap(({ target, cases }) => {
    const byFolder = new Map();
    for (const test of cases) {
        const folder = test.file.split('/').slice(0, 2).join('/');
        const entry = byFolder.get(folder) ?? { total: 0, passed: 0 };
        entry.total += 1;
        entry.passed += test.passed ? 1 : 0;
        byFolder.set(folder, entry);
    }
    return [...byFolder].map(([folder, { total, passed }]) => ({ target, folder, total, passed }));
});

// The scenarios, file by file, on the in-memory storage and on PostgreSQL side by side.
const scenarioFiles = (target) => {
    const files = new Map();
    for (const test of runs.find((run) => run.target === target)?.cases ?? []) {
        if (test.file.startsWith('tests/scenarios/')) {
            const entry = files.get(test.file) ?? { total: 0, passed: 0 };
            entry.total += 1;
            entry.passed += test.passed ? 1 : 0;
            files.set(test.file, entry);
        }
    }
    return files;
};
const onMemory = scenarioFiles('scenarios');
const onPostgres = scenarioFiles('scenarios-db');
const scenarioRows = [...new Set([...onMemory.keys(), ...onPostgres.keys()])].sort();
const fraction = (entry) => (entry ? `${String(entry.passed)}/${String(entry.total)}` : 'not run');

// SQL statements per request for 1 and for 50 rows, written by the test T2-AC-3 into this file.
const SQL_COUNT = 'reports/sql-count.json';
const sqlCounts = fs.existsSync(path.join(ROOT, SQL_COUNT)) ? JSON.parse(read(SQL_COUNT)) : [];

// --- Acceptance criteria ----------------------------------------------------------------------

const title = /^# (Task #\d+ - .+)$/m.exec(spec)?.[1] ?? `Task #${task}`;
const criteriaText = spec.slice(spec.indexOf('## Acceptance criteria'));

const criteria = criteriaText
    .split(/\n(?=- \*\*T\d+-AC-)/)
    .slice(1)
    .map((block) => {
        const id = /^- \*\*(T\d+-AC-\d+(?:-rev\d+)?)\*\*/.exec(block)?.[1] ?? '';
        const [wording, verifiedBy = ''] = block
            .replace(/^- \*\*[^*]+\*\*\s*/, '')
            .split(/\n\s*Verified by:\s*/);
        return { id, wording: wording.trim(), verifiedBy: verifiedBy.trim() };
    });

function checkCriterion({ id, verifiedBy }) {
    const baseId = id.replace(/-rev\d+$/, '');
    if (verifiedBy.startsWith('test')) {
        const tests = testCases.filter((test) => test.name.startsWith(`${baseId} `));
        const ok = tests.length > 0 && tests.every((test) => test.passed);
        return {
            ok,
            detail: `${String(tests.filter((test) => test.passed).length)}/${String(tests.length)} tests`,
        };
    }
    const targets = [...verifiedBy.matchAll(/`make ([\w-]+)`/g)].map((match) => match[1]);
    if (targets.length === 0) {
        return { ok: false, detail: `no test or make target in "${verifiedBy}"` };
    }
    for (const target of targets) {
        if (!results.has(target)) {
            results.set(target, make(target));
        }
    }
    return {
        ok: targets.every((target) => results.get(target).ok),
        detail: targets
            .map((target) => `make ${target}: ${mark(results.get(target).ok)}`)
            .join(', '),
    };
}

const checked = criteria.map((criterion) => ({ ...criterion, ...checkCriterion(criterion) }));
// The spec lint accepts a draft without criteria (SF-6); a report on one must not pass.
if (checked.length === 0) {
    checked.push({
        id: `T${task}-AC`,
        wording: 'The spec has acceptance criteria.',
        verifiedBy: `${DOCS}/spec.md`,
        ok: false,
        detail: 'no criteria found',
    });
}

// --- Section -----------------------------------------------------------------------------------

// The demos are the make targets that the criteria name as `make <name>-demo`.
const demos = [...results.keys()]
    .filter((target) => target.endsWith('-demo'))
    .map((target) => {
        const file = `reports/${target}.txt`;
        const lines = fs.existsSync(path.join(ROOT, file))
            ? read(file)
                  .split('\n')
                  .filter((line) => /^(PASS|FAIL|result:)/.test(line))
            : [`${target} did not write ${file}`];
        return { target, ok: results.get(target).ok, lines };
    });

// The sha of /version is written at build time; it must be the commit that is checked out.
const BUILD_INFO = 'src/health/build-info.generated.ts';
const builtSha = /BUILD_SHA = '([0-9a-f]{40})'/.exec(
    fs.existsSync(path.join(ROOT, BUILD_INFO)) ? read(BUILD_INFO) : '',
)?.[1];
const headSha = git(['rev-parse', 'HEAD']);
const versionOk = builtSha !== undefined && builtSha === headSha;

const allOk =
    results.get('verify').ok &&
    (!needsDatabase || results.get('verify-db').ok) &&
    versionOk &&
    demos.every((demo) => demo.ok) &&
    sqlCounts.every((row) => row.ok) &&
    checked.every((c) => c.ok);
const tree = dirty === 0 ? 'clean working tree' : `${String(dirty)} uncommitted paths`;

const markdown = [
    `# ${title}`,
    '',
    `Generated by \`make report T=${task}\` from commit \`${sha}\` (${date}), ${tree}. Overall: **${mark(allOk)}**.`,
    `Criteria come from [spec.md](../%23${task}/spec.md).`,
    '',
    '## make verify',
    '',
    '| Step | Result | Time |',
    '| --- | --- | --- |',
    ...steps.map(
        (step) =>
            `| \`make ${step}\` | ${mark(results.get(step).ok)} | ${String(results.get(step).seconds)} s |`,
    ),
    '',
    ...(needsDatabase
        ? [
              '## make verify-db',
              '',
              '| Step | Result | Time |',
              '| --- | --- | --- |',
              ...stepsDb.map(
                  (step) =>
                      `| \`make ${step}\` | ${mark(results.get(step).ok)} | ${String(results.get(step).seconds)} s |`,
              ),
              '',
          ]
        : []),
    '## Tests',
    '',
    `${String(testCases.filter((test) => test.passed).length)} of ${String(testCases.length)} test runs passed (the scenarios run twice, once per storage).`,
    '',
    '| Run | Folder | Passed |',
    '| --- | --- | --- |',
    ...folderRows.map(
        ({ target, folder, total, passed }) =>
            `| \`make ${target}\` | \`${folder}\` | ${String(passed)}/${String(total)} |`,
    ),
    '',
    ...(scenarioRows.length > 0
        ? [
              '## Scenarios on memory and on PostgreSQL',
              '',
              '| Scenario file | memory (`make scenarios`) | PostgreSQL (`make scenarios-db`) |',
              '| --- | --- | --- |',
              ...scenarioRows.map(
                  (file) =>
                      `| \`${file}\` | ${fraction(onMemory.get(file))} | ${fraction(onPostgres.get(file))} |`,
              ),
              '',
          ]
        : []),
    ...(sqlCounts.length > 0
        ? [
              '## SQL statements per request',
              '',
              'Counted by the application for each request, with 1 row and with 50 rows (test `T2-AC-3`).',
              '',
              '| Request | 1 row | 50 rows | Budget | Result |',
              '| --- | --- | --- | --- | --- |',
              ...sqlCounts.map(
                  (row) =>
                      `| ${cell(row.request)} | ${String(row.few)} | ${String(row.many)} | ${String(row.budget)} | ${mark(row.ok)} |`,
              ),
              '',
          ]
        : []),
    '## /version',
    '',
    `\`/version\` returns the sha written at build time: ${builtSha === undefined ? 'none found' : `\`${builtSha.slice(0, 12)}\``}; checked out: \`${headSha.slice(0, 12)}\`. ${mark(versionOk)}`,
    '',
    '## Acceptance criteria',
    '',
    '| Criterion | Verified by | Result |',
    '| --- | --- | --- |',
    ...checked.map(
        (c) =>
            `| **${c.id}** ${cell(c.wording)} | ${cell(c.verifiedBy)} | ${mark(c.ok)} (${cell(c.detail)}) |`,
    ),
    '',
    ...demos.flatMap((demo) => [
        `## make ${demo.target}: ${mark(demo.ok)}`,
        '',
        '```text',
        ...demo.lines,
        '```',
        '',
    ]),
].join('\n');

// --- docs/#N/report.md -------------------------------------------------------------------------

// Same formatting as every other Markdown file, so the report passes `make lint`.
const options = (await prettier.resolveConfig(REPORT)) ?? {};
fs.mkdirSync(path.dirname(REPORT), { recursive: true });
fs.writeFileSync(
    REPORT,
    await prettier.format(
        `${markdown}
`,
        { ...options, filepath: REPORT },
    ),
);

console.log(`report: wrote ${DOCS}/report.md: ${mark(allOk)}`);
process.exitCode = allOk ? 0 : 1;
