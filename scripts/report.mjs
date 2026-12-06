/**
 * Writes docs/#N/report.md: `make report T=N`.
 *
 * Runs every prerequisite of `make verify` one by one, counts the tests from Vitest's JSON report,
 * runs `make hooks-demo` and `make deps-demo`, and maps every acceptance criterion of
 * docs/#N/spec.md to the result of the check its "Verified by" line names. Only that report is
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
const VITEST_JSON = 'reports/vitest.json';

function git(args) {
    return spawnSync('git', args, { cwd: process.cwd(), encoding: 'utf8' }).stdout.trim();
}

/** Runs a make target and measures it; output is kept for the console only. */
function make(target, env = {}) {
    const started = Date.now();
    console.log(`report: make ${target}`);
    const result = spawnSync('make', [target], {
        cwd: ROOT,
        encoding: 'utf8',
        env: { ...process.env, ...env },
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

const verifyLine = /^verify:([^#\n]*)##/m.exec(read('Makefile'));
if (!verifyLine) {
    throw new Error('Makefile has no "verify: ... ##" line');
}
const steps = verifyLine[1].trim().split(/\s+/);
const results = new Map();
for (const step of steps) {
    const env =
        step === 'test'
            ? {
                  VITEST_FLAGS: `--reporter=default --reporter=json --outputFile.json=${VITEST_JSON}`,
              }
            : {};
    results.set(step, make(step, env));
}
results.set('verify', {
    ok: steps.every((step) => results.get(step).ok),
    seconds: steps.reduce((sum, step) => sum + results.get(step).seconds, 0),
});

// --- Tests -------------------------------------------------------------------------------------

const vitest = fs.existsSync(path.join(ROOT, VITEST_JSON))
    ? JSON.parse(read(VITEST_JSON))
    : { numTotalTests: 0, numPassedTests: 0, numFailedTests: 0, testResults: [] };
const testCases = vitest.testResults.flatMap((file) =>
    file.assertionResults.map((test) => ({
        file: path.relative(ROOT, file.name).replaceAll('\\', '/'),
        name: [...test.ancestorTitles, test.title].join(' '),
        passed: test.status === 'passed',
    })),
);
const byFolder = new Map();
for (const test of testCases) {
    const folder = test.file.split('/').slice(0, 2).join('/');
    const entry = byFolder.get(folder) ?? { total: 0, passed: 0 };
    entry.total += 1;
    entry.passed += test.passed ? 1 : 0;
    byFolder.set(folder, entry);
}

// --- Demos -------------------------------------------------------------------------------------

const demos = ['hooks-demo', 'deps-demo'].map((target) => {
    const result = make(target);
    results.set(target, result);
    const file = `reports/${target}.txt`;
    const lines = fs.existsSync(path.join(ROOT, file))
        ? read(file)
              .split('\n')
              .filter((line) => /^(PASS|FAIL|result:)/.test(line))
        : [`${target} did not write ${file}`];
    return { target, ok: result.ok, lines };
});

// --- Acceptance criteria ----------------------------------------------------------------------

const spec = read(`${DOCS}/spec.md`);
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

const allOk =
    results.get('verify').ok && demos.every((demo) => demo.ok) && checked.every((c) => c.ok);
const tree = dirty === 0 ? 'clean working tree' : `${String(dirty)} uncommitted paths`;

const markdown = [
    `# ${title}`,
    '',
    `Generated by \`make report T=${task}\` from commit \`${sha}\` (${date}), ${tree}. Overall: **${mark(allOk)}**.`,
    `Criteria come from [spec.md](spec.md).`,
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
    '## Tests',
    '',
    `${String(vitest.numPassedTests)} of ${String(vitest.numTotalTests)} tests passed.`,
    '',
    '| Folder | Passed |',
    '| --- | --- |',
    ...[...byFolder].map(
        ([folder, { total, passed }]) => `| \`${folder}\` | ${String(passed)}/${String(total)} |`,
    ),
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
