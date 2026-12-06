import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const ROOT = path.resolve(import.meta.dirname, '../..');
const REMARK_CLI = path.join(ROOT, 'node_modules/remark-cli/cli.js');

interface SpecParts {
    heading: string;
    subsections: string[];
    criteria: string[];
    extraWords: number;
}

const VALID_CRITERIA = [
    '- **T1-AC-1** `make verify` passes.\n  Verified by: make target `make verify`',
    '- **T1-AC-2** Hooks block bad commits.\n  Verified by: make targets `make hooks-demo` and `make lint`',
];

const VALID: SpecParts = {
    heading: '# Task #1 - Foundation',
    subsections: ['What and why', 'Modules', 'Out of scope', 'Acceptance criteria'],
    criteria: VALID_CRITERIA,
    extraWords: 0,
};

function spec(overrides: Partial<SpecParts> = {}): string {
    const parts = { ...VALID, ...overrides };
    const body = parts.subsections.map((title) =>
        title === 'Acceptance criteria'
            ? `## ${title}\n\n${parts.criteria.join('\n')}\n`
            : `## ${title}\n\nText.\n`,
    );
    const filler = parts.extraWords > 0 ? `${'word '.repeat(parts.extraWords).trim()}\n\n` : '';
    return `${parts.heading}\n\n${filler}${body.join('\n')}`;
}

/** Task 2 spec in the folder of task 2; used where the folder and the heading disagree. */
const TASK_2: Partial<SpecParts> = {
    heading: '# Task #2 - Scenarios',
    criteria: ['- **T2-AC-1** Works.\n  Verified by: test `T2-AC-1`'],
};

const AUDIT = '# Task #1 - Foundation\n\nFindings.\n';
const SPEC_FILE = 'docs/#1/spec.md';

/** Each case is a directory; the expected rule must be reported for exactly that file. */
const CASES: { name: string; files: Record<string, string>; file: string; rule: string | null }[] =
    [
        { name: 'complete spec', files: { [SPEC_FILE]: spec() }, file: SPEC_FILE, rule: null },
        {
            name: 'draft without criteria, before the criteria commit',
            files: {
                [SPEC_FILE]: spec({ subsections: ['What and why', 'Modules', 'Out of scope'] }),
            },
            file: SPEC_FILE,
            rule: null,
        },
        {
            name: 'draft without a design subsection',
            files: { [SPEC_FILE]: spec({ subsections: ['What and why', 'Out of scope'] }) },
            file: SPEC_FILE,
            rule: 'SF-3',
        },
        {
            name: 'spec of task 2 in docs/#2',
            files: { 'docs/#2/spec.md': spec(TASK_2) },
            file: 'docs/#2/spec.md',
            rule: null,
        },
        {
            name: 'heading of another task',
            files: { [SPEC_FILE]: spec(TASK_2) },
            file: SPEC_FILE,
            rule: 'SF-1',
        },
        {
            name: 'heading not "Task #N - title"',
            files: { [SPEC_FILE]: spec({ heading: '# Task 1: Foundation' }) },
            file: SPEC_FILE,
            rule: 'SF-1',
        },
        {
            name: 'two "#" headings',
            files: { [SPEC_FILE]: `${spec()}\n# Another\n` },
            file: SPEC_FILE,
            rule: 'SF-1',
        },
        {
            name: 'longer than one page',
            files: { [SPEC_FILE]: spec({ extraWords: 600 }) },
            file: SPEC_FILE,
            rule: 'SF-2',
        },
        {
            name: 'no "What and why"',
            files: {
                [SPEC_FILE]: spec({
                    subsections: ['Modules', 'Data', 'Out of scope', 'Acceptance criteria'],
                }),
            },
            file: SPEC_FILE,
            rule: 'SF-3',
        },
        {
            name: 'no design subsection',
            files: {
                [SPEC_FILE]: spec({
                    subsections: ['What and why', 'Out of scope', 'Acceptance criteria'],
                }),
            },
            file: SPEC_FILE,
            rule: 'SF-3',
        },
        {
            name: 'criteria before "Out of scope"',
            files: {
                [SPEC_FILE]: spec({
                    subsections: ['What and why', 'Modules', 'Acceptance criteria', 'Out of scope'],
                }),
            },
            file: SPEC_FILE,
            rule: 'SF-3',
        },
        {
            name: 'criterion without an ID',
            files: { [SPEC_FILE]: spec({ criteria: ['- Passes.\n  Verified by: test `x`'] }) },
            file: SPEC_FILE,
            rule: 'SF-5',
        },
        {
            name: 'criterion of another task',
            files: {
                [SPEC_FILE]: spec({
                    criteria: ['- **T2-AC-1** Passes.\n  Verified by: test `x`'],
                }),
            },
            file: SPEC_FILE,
            rule: 'SF-5',
        },
        {
            name: 'criteria numbered with a gap',
            files: {
                [SPEC_FILE]: spec({
                    criteria: [
                        '- **T1-AC-1** One.\n  Verified by: test `a`',
                        '- **T1-AC-3** Three.\n  Verified by: test `b`',
                    ],
                }),
            },
            file: SPEC_FILE,
            rule: 'SF-5',
        },
        {
            name: 'criterion without "Verified by"',
            files: { [SPEC_FILE]: spec({ criteria: ['- **T1-AC-1** Passes.'] }) },
            file: SPEC_FILE,
            rule: 'SF-5',
        },
        {
            name: '"Verified by" that names no test, hook or make target',
            files: {
                [SPEC_FILE]: spec({
                    criteria: ['- **T1-AC-1** Passes.\n  Verified by: looking at it'],
                }),
            },
            file: SPEC_FILE,
            rule: 'SF-5',
        },
        {
            name: 'revised criterion with old wording and audit link',
            files: {
                [SPEC_FILE]: spec({
                    criteria: [
                        '- **T1-AC-1-rev2** ~~Old.~~ New ([audit](../%231/audit.md), T1-AI-CUT-1).\n  Verified by: test `T1-AC-1`',
                    ],
                }),
                'docs/#1/audit.md': AUDIT,
            },
            file: SPEC_FILE,
            rule: null,
        },
        {
            name: 'revised criterion without old wording',
            files: {
                [SPEC_FILE]: spec({
                    criteria: [
                        '- **T1-AC-1-rev2** New ([audit](../%231/audit.md)).\n  Verified by: test `T1-AC-1`',
                    ],
                }),
                'docs/#1/audit.md': AUDIT,
            },
            file: SPEC_FILE,
            rule: 'SF-7',
        },
        {
            name: 'revised criterion without audit link',
            files: {
                [SPEC_FILE]: spec({
                    criteria: ['- **T1-AC-1-rev2** ~~Old.~~ New.\n  Verified by: test `T1-AC-1`'],
                }),
            },
            file: SPEC_FILE,
            rule: 'SF-7',
        },
        {
            name: 'spec outside docs/#N',
            files: { 'spec.md': '# Specification\n\n## Anything\n' },
            file: 'spec.md',
            rule: null,
        },
        {
            name: 'other Markdown file in docs/#N',
            files: { 'docs/#1/notes.md': '# Notes\n\n## Anything\n' },
            file: 'docs/#1/notes.md',
            rule: null,
        },
    ];

/** remark's report and its messages grouped by file path relative to the work directory. */
let report: string;
let messages: Map<string, string[]>;
let workDir: string;

beforeAll(() => {
    workDir = mkdtempSync(path.join(tmpdir(), 'spec-lint-'));
    CASES.forEach((testCase, index) => {
        for (const [file, content] of Object.entries(testCase.files)) {
            const target = path.join(workDir, `case-${String(index)}`, file);
            mkdirSync(path.dirname(target), { recursive: true });
            writeFileSync(target, content);
        }
    });
    const result = spawnSync(
        process.execPath,
        [
            REMARK_CLI,
            '.',
            '--rc-path',
            path.join(ROOT, '.remarkrc.js'),
            '--no-ignore',
            '--quiet',
            '--no-stdout',
            '--no-color',
        ],
        { cwd: workDir, encoding: 'utf8' },
    );
    report = result.stderr;
    messages = new Map();
    let current = '';
    for (const line of report.split(/\r?\n/)) {
        if (/^\S.*\.md$/.test(line)) {
            current = line.replaceAll('\\', '/');
            messages.set(current, []);
        } else if (current && line.trim()) {
            messages.get(current)?.push(line);
        }
    }
});

afterAll(() => {
    rmSync(workDir, { recursive: true, force: true });
});

describe('tooling: spec check (standards/spec-format.md)', () => {
    it('processes every file without errors', () => {
        expect(report).not.toMatch(/Cannot process file|\berror\b/);
    });

    it.each(CASES.map((testCase, index) => ({ ...testCase, index })))(
        '$name -> $rule',
        ({ index, file, rule }) => {
            const reported = messages.get(`case-${String(index)}/${file}`) ?? [];
            if (rule === null) {
                expect(reported).toEqual([]);
            } else {
                expect(reported.some((line) => line.includes(`${rule}:`))).toBe(true);
            }
        },
    );
});
