/**
 * Writes the section of task N in report.md: `make report T=N`.
 *
 * Runs every prerequisite of `make verify` one by one, counts the tests from Vitest's JSON report,
 * runs `make hooks-demo` and `make deps-demo`, and maps every acceptance criterion of
 * spec.md#task-N to the result of the check its "Verified by" line names. Only the task N section
 * of report.md is replaced; other sections stay as they are. The exit code is non-zero if any
 * check failed, but the section is written either way.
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
const REPORT = path.join(ROOT, 'report.md');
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
    .filter((line) => line.trim() !== '' && !line.endsWith(' report.md')).length;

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

const spec = read('spec.md');
const anchor = `<a id="task-${task}"></a>`;
const start = spec.indexOf(anchor);
if (start === -1) {
    throw new Error(`spec.md has no section ${anchor}`);
}
const next = spec.indexOf('<a id="task-', start + anchor.length);
const section = spec.slice(start, next === -1 ? undefined : next);
const title = /^## (Task #\d+ - .+)$/m.exec(section)?.[1] ?? `Task #${task}`;
const criteriaText = section.slice(section.indexOf('### Acceptance criteria'));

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

// --- Section -----------------------------------------------------------------------------------

const allOk =
    results.get('verify').ok && demos.every((demo) => demo.ok) && checked.every((c) => c.ok);
const tree = dirty === 0 ? 'clean working tree' : `${String(dirty)} uncommitted paths`;

const markdown = [
    anchor,
    '',
    `## ${title}`,
    '',
    `Generated by \`make report T=${task}\` from commit \`${sha}\` (${date}), ${tree}. Overall: **${mark(allOk)}**.`,
    `Criteria come from [spec.md](spec.md#task-${task}).`,
    '',
    '### make verify',
    '',
    '| Step | Result | Time |',
    '| --- | --- | --- |',
    ...steps.map(
        (step) =>
            `| \`make ${step}\` | ${mark(results.get(step).ok)} | ${String(results.get(step).seconds)} s |`,
    ),
    '',
    '### Tests',
    '',
    `${String(vitest.numPassedTests)} of ${String(vitest.numTotalTests)} tests passed.`,
    '',
    '| Folder | Passed |',
    '| --- | --- |',
    ...[...byFolder].map(
        ([folder, { total, passed }]) => `| \`${folder}\` | ${String(passed)}/${String(total)} |`,
    ),
    '',
    '### Acceptance criteria',
    '',
    '| Criterion | Verified by | Result |',
    '| --- | --- | --- |',
    ...checked.map(
        (c) =>
            `| **${c.id}** ${cell(c.wording)} | ${cell(c.verifiedBy)} | ${mark(c.ok)} (${cell(c.detail)}) |`,
    ),
    '',
    ...demos.flatMap((demo) => [
        `### make ${demo.target}: ${mark(demo.ok)}`,
        '',
        '```text',
        ...demo.lines,
        '```',
        '',
    ]),
].join('\n');

// --- report.md: replace only this task's section ----------------------------------------------

const HEADER =
    '# fintrack-api report\n\nEach section is generated by `make report T=N`; edit the generator, not the section.\n\n';
const current = fs.existsSync(REPORT) ? fs.readFileSync(REPORT, 'utf8') : HEADER;
const sections = [...current.matchAll(/<a id="task-(\d+)"><\/a>/g)].map((match) => ({
    task: Number(match[1]),
    index: match.index,
}));
const own = sections.find((s) => s.task === Number(task));
let updated;
if (own) {
    const after = sections.find((s) => s.index > own.index);
    updated = `${current.slice(0, own.index)}${markdown}\n${after ? current.slice(after.index) : ''}`;
} else {
    const later = sections.find((s) => s.task > Number(task));
    updated = later
        ? `${current.slice(0, later.index)}${markdown}\n${current.slice(later.index)}`
        : `${current.trimEnd()}\n\n${markdown}\n`;
}

// Same formatting as every other Markdown file, so the generated section passes `make lint`.
const options = (await prettier.resolveConfig(REPORT)) ?? {};
fs.writeFileSync(REPORT, await prettier.format(updated, { ...options, filepath: REPORT }));

console.log(`report: wrote report.md#task-${task}: ${mark(allOk)}`);
process.exitCode = allOk ? 0 : 1;
