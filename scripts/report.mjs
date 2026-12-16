/**
 * Writes docs/#N/report.md: `make report T=N`.
 *
 * Runs every prerequisite of `make verify` one by one (and of `make verify-db`, when a criterion
 * needs the database) and the targets the criteria name, counts the tests from the JSON report of
 * each Vitest run, adds coverage and mutation testing for a spec that names `make mutation`, and
 * adds what GitHub and staging show for a spec that names `make ci-demo`, and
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
import { mutationReport } from './mutation-report.mjs';
import { compareWithCommitted } from './report-comparison.mjs';
import { deliveryReport, EVIDENCE_TARGETS } from './delivery-report.mjs';
import { performanceReport } from './performance-report.mjs';

const task = process.argv[2] ?? '';
if (!/^[1-9]\d*$/.test(task)) {
    console.error('usage: make report T=<task number>');
    process.exit(2);
}

const ROOT = git(['rev-parse', '--show-toplevel']);
const DOCS = `docs/#${task}`;
const REPORT = path.join(ROOT, DOCS, 'report.md');
// The make targets that run Vitest; each writes its own JSON report, so their results stay apart.
const VITEST_TARGETS = [
    'test',
    'coverage',
    'scenarios',
    'scenarios-db',
    'test-db',
    'test-int',
    'e2e',
];
// A report is made from full runs: nothing is taken from the incremental cache of Stryker.
const TARGET_ENV = { mutation: { STRYKER_FLAGS: '--force' } };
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
        env: { ...process.env, ...flags, ...TARGET_ENV[target], ...env },
        // The output of a mutation run is larger than the default of 1 MiB.
        maxBuffer: 64 * 1024 * 1024,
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

const spec = read(`${DOCS}/spec.md`);

// --- Acceptance criteria of the spec -----------------------------------------------------------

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

const targetsNamed = ({ verifiedBy }) =>
    [...verifiedBy.matchAll(/`make ([\w-]+)`/g)].map((match) => match[1]);

// `make verify-db` joins the report when a criterion needs the database of docker compose.
const dbSteps = targetsOf('verify-db') ?? [];
const needsDatabase = criteria.some((criterion) =>
    targetsNamed(criterion).some((target) => dbSteps.includes(target)),
);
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

// Measured runs are recorded, not repeated (see performance-report.mjs).
const measured = spec.includes('`make load`')
    ? performanceReport({ root: ROOT, docs: DOCS })
    : null;
for (const [target, result] of measured?.results ?? []) {
    results.set(target, result);
}

// The targets the criteria name, once each. `make report` is this run (see checkCriterion).
for (const target of criteria.flatMap(targetsNamed)) {
    if (target !== 'report' && !EVIDENCE_TARGETS.includes(target) && !results.has(target)) {
        results.set(target, make(target));
    }
}

// --- What GitHub and staging show ---------------------------------------------------------------

const delivery = spec.includes('`make ci-demo`') ? deliveryReport({ root: ROOT }) : null;
for (const [target, result] of delivery?.results ?? []) {
    results.set(target, result);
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
                target,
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

// --- Coverage and mutation testing -------------------------------------------------------------

// Only for a criterion: a spec may name `make mutation` elsewhere, as the CI table of task #4 does.
const quality = criteria.some((criterion) => targetsNamed(criterion).includes('mutation'))
    ? mutationReport({ read, root: ROOT, file: `${DOCS}/mutants.json` })
    : null;

/** T3-AC-7: compared with the report of the last commit that changed it. */
function sameAsCommitted() {
    const committed = spawnSync('git', ['show', `HEAD:${DOCS}/report.md`], {
        cwd: ROOT,
        encoding: 'utf8',
    });
    const inputs = [
        'src',
        'packages',
        'tests',
        'prisma',
        'pnpm-lock.yaml',
        'scripts/critical-files.mjs',
    ];
    const configs = ['vitest.config.js', 'vitest.mutation.config.js', 'stryker.config.mjs'];
    return compareWithCommitted({
        committed: committed.status === 0 ? committed.stdout : null,
        dirty,
        unchanged: (from) =>
            spawnSync('git', ['diff', '--quiet', from, '--', ...inputs, ...configs], { cwd: ROOT })
                .status === 0,
        summary: quality?.summary ?? null,
    });
}

function checkCriterion(criterion) {
    const { id, verifiedBy } = criterion;
    const baseId = id.replace(/-rev\d+$/, '');
    const targets = targetsNamed(criterion);
    const failed = targets.filter((target) => results.get(target)?.ok === false);
    if (verifiedBy.startsWith('test')) {
        // Only the runs of the targets the line names, when it names any.
        const tests = testCases.filter(
            (test) =>
                test.name.startsWith(`${baseId} `) &&
                (targets.length === 0 || targets.includes(test.target)),
        );
        const ok = tests.length > 0 && tests.every((test) => test.passed) && failed.length === 0;
        return {
            ok,
            detail: [
                `${String(tests.filter((test) => test.passed).length)}/${String(tests.length)} tests`,
                ...failed.map((target) => `make ${target}: FAIL`),
            ].join(', '),
        };
    }
    if (targets.length === 0) {
        return { ok: false, detail: `no test or make target in "${verifiedBy}"` };
    }
    const outcomes = targets.map((target) => {
        if (target === 'report') {
            const same = sameAsCommitted();
            return { ok: same.ok, text: `make report: this run, ${same.detail}` };
        }
        const { ok } = results.get(target);
        return { ok, text: `make ${target}: ${mark(ok)}` };
    });
    // The mutation score alone is not enough: every mutant left alive needs its class.
    if (targets.includes('mutation') && quality !== null) {
        const count = quality.problems.length;
        outcomes.push({
            ok: count === 0,
            text: count === 0 ? 'every mutant classified' : `${String(count)} problems`,
        });
    }
    // `make ci` shows the checks locally; CI itself has to have run them on main too.
    if (targets.includes('ci') && delivery !== null) {
        outcomes.push(delivery.mainRun);
    }
    return {
        ok: outcomes.every((outcome) => outcome.ok),
        detail: outcomes.map((outcome) => outcome.text).join(', '),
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
    .filter((target) => target.endsWith('-demo') && !EVIDENCE_TARGETS.includes(target))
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
    (delivery?.ok ?? true) &&
    (!needsDatabase || sqlCounts.every((row) => row.ok)) &&
    checked.every((c) => c.ok);
const tree = dirty === 0 ? 'clean working tree' : `${String(dirty)} uncommitted paths`;

const markdown = [
    `# ${title}`,
    '',
    `Generated by \`make report T=${task}\` from commit \`${sha}\` (${date}), ${tree}. Overall: **${mark(allOk)}**.`,
    `Criteria come from [spec.md](../%23${task}/spec.md).`,
    '',
    ...(quality === null ? [] : [quality.summary, '']),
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
    `${String(testCases.filter((test) => test.passed).length)} of ${String(testCases.length)} test runs passed (${onPostgres.size > 0 ? 'the scenarios run twice, once per storage' : 'a test that two targets run is counted in each'}).`,
    '',
    '| Run | Folder | Passed |',
    '| --- | --- | --- |',
    ...folderRows.map(
        ({ target, folder, total, passed }) =>
            `| \`make ${target}\` | \`${folder}\` | ${String(passed)}/${String(total)} |`,
    ),
    '',
    ...(onPostgres.size > 0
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
    ...(quality?.lines ?? []),
    ...(delivery?.lines ?? []),
    ...(measured?.lines ?? []),
    ...(sqlCounts.length > 0 && needsDatabase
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
