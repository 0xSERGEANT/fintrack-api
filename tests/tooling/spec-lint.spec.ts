import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const ROOT = path.resolve(import.meta.dirname, '../..');
const REMARK_CLI = path.join(ROOT, 'node_modules/remark-cli/cli.js');

interface SectionParts {
    anchor: string;
    heading: string;
    subsections: string[];
    criteria: string[];
    extraWords: number;
}

const VALID_CRITERIA = [
    '- **T1-AC-1** `make verify` passes.\n  Verified by: make target `make verify`',
    '- **T1-AC-2** Hooks block bad commits.\n  Verified by: make targets `make hooks-demo` and `make lint`',
];

const VALID: SectionParts = {
    anchor: '<a id="task-1"></a>',
    heading: '## Task #1 - Foundation',
    subsections: ['What and why', 'Modules', 'Out of scope', 'Acceptance criteria'],
    criteria: VALID_CRITERIA,
    extraWords: 0,
};

function section(overrides: Partial<SectionParts> = {}): string {
    const parts = { ...VALID, ...overrides };
    const body = parts.subsections.map((title) =>
        title === 'Acceptance criteria'
            ? `### ${title}\n\n${parts.criteria.join('\n')}\n`
            : `### ${title}\n\nText.\n`,
    );
    const filler = parts.extraWords > 0 ? `${'word '.repeat(parts.extraWords).trim()}\n\n` : '';
    const anchor = parts.anchor ? `${parts.anchor}\n\n` : '';
    return `${anchor}${parts.heading}\n\n${filler}${body.join('\n')}`;
}

function spec(...sections: string[]): string {
    return `# Specification\n\n${sections.join('\n')}`;
}

const AUDIT = '# Audit\n\n<a id="task-1"></a>\n\n## Task #1 - Foundation\n\nFindings.\n';

/** Each case is a directory; the expected rule must be reported for exactly that file. */
const CASES: { name: string; files: Record<string, string>; file: string; rule: string | null }[] =
    [
        {
            name: 'complete section',
            files: { 'spec.md': spec(section()) },
            file: 'spec.md',
            rule: null,
        },
        {
            name: 'two tasks in order',
            files: {
                'spec.md': spec(
                    section(),
                    section({
                        anchor: '<a id="task-2"></a>',
                        heading: '## Task #2 - Scenarios',
                        criteria: ['- **T2-AC-1** Works.\n  Verified by: test `T2-AC-1`'],
                    }),
                ),
            },
            file: 'spec.md',
            rule: null,
        },
        {
            name: 'missing anchor',
            files: { 'spec.md': spec(section({ anchor: '' })) },
            file: 'spec.md',
            rule: 'SF-1',
        },
        {
            name: 'anchor of another task',
            files: { 'spec.md': spec(section({ anchor: '<a id="task-2"></a>' })) },
            file: 'spec.md',
            rule: 'SF-1',
        },
        {
            name: 'heading not "Task #N - title"',
            files: { 'spec.md': spec(section({ heading: '## Task 1: Foundation' })) },
            file: 'spec.md',
            rule: 'SF-1',
        },
        {
            name: 'tasks out of order',
            files: {
                'spec.md': spec(
                    section({
                        anchor: '<a id="task-2"></a>',
                        heading: '## Task #2 - Scenarios',
                        criteria: ['- **T2-AC-1** Works.\n  Verified by: test `T2-AC-1`'],
                    }),
                ),
            },
            file: 'spec.md',
            rule: 'SF-1',
        },
        {
            name: 'longer than one page',
            files: { 'spec.md': spec(section({ extraWords: 600 })) },
            file: 'spec.md',
            rule: 'SF-2',
        },
        {
            name: 'no "What and why"',
            files: {
                'spec.md': spec(
                    section({
                        subsections: ['Modules', 'Data', 'Out of scope', 'Acceptance criteria'],
                    }),
                ),
            },
            file: 'spec.md',
            rule: 'SF-3',
        },
        {
            name: 'no design subsection',
            files: {
                'spec.md': spec(
                    section({
                        subsections: ['What and why', 'Out of scope', 'Acceptance criteria'],
                    }),
                ),
            },
            file: 'spec.md',
            rule: 'SF-3',
        },
        {
            name: 'criteria before "Out of scope"',
            files: {
                'spec.md': spec(
                    section({
                        subsections: [
                            'What and why',
                            'Modules',
                            'Acceptance criteria',
                            'Out of scope',
                        ],
                    }),
                ),
            },
            file: 'spec.md',
            rule: 'SF-3',
        },
        {
            name: 'criterion without an ID',
            files: {
                'spec.md': spec(section({ criteria: ['- Passes.\n  Verified by: test `x`'] })),
            },
            file: 'spec.md',
            rule: 'SF-5',
        },
        {
            name: 'criterion of another task',
            files: {
                'spec.md': spec(
                    section({ criteria: ['- **T2-AC-1** Passes.\n  Verified by: test `x`'] }),
                ),
            },
            file: 'spec.md',
            rule: 'SF-5',
        },
        {
            name: 'criteria numbered with a gap',
            files: {
                'spec.md': spec(
                    section({
                        criteria: [
                            '- **T1-AC-1** One.\n  Verified by: test `a`',
                            '- **T1-AC-3** Three.\n  Verified by: test `b`',
                        ],
                    }),
                ),
            },
            file: 'spec.md',
            rule: 'SF-5',
        },
        {
            name: 'criterion without "Verified by"',
            files: { 'spec.md': spec(section({ criteria: ['- **T1-AC-1** Passes.'] })) },
            file: 'spec.md',
            rule: 'SF-5',
        },
        {
            name: '"Verified by" that names no test, hook or make target',
            files: {
                'spec.md': spec(
                    section({ criteria: ['- **T1-AC-1** Passes.\n  Verified by: looking at it'] }),
                ),
            },
            file: 'spec.md',
            rule: 'SF-5',
        },
        {
            name: 'revised criterion with old wording and audit link',
            files: {
                'spec.md': spec(
                    section({
                        criteria: [
                            '- **T1-AC-1-rev2** ~~Old.~~ New ([audit](audit.md#task-1), T1-AI-CUT-1).\n  Verified by: test `T1-AC-1`',
                        ],
                    }),
                ),
                'audit.md': AUDIT,
            },
            file: 'spec.md',
            rule: null,
        },
        {
            name: 'revised criterion without old wording',
            files: {
                'spec.md': spec(
                    section({
                        criteria: [
                            '- **T1-AC-1-rev2** New ([audit](audit.md#task-1)).\n  Verified by: test `T1-AC-1`',
                        ],
                    }),
                ),
                'audit.md': AUDIT,
            },
            file: 'spec.md',
            rule: 'SF-7',
        },
        {
            name: 'revised criterion without audit link',
            files: {
                'spec.md': spec(
                    section({
                        criteria: [
                            '- **T1-AC-1-rev2** ~~Old.~~ New.\n  Verified by: test `T1-AC-1`',
                        ],
                    }),
                ),
            },
            file: 'spec.md',
            rule: 'SF-7',
        },
        {
            name: 'other Markdown file',
            files: { 'notes.md': '# Notes\n\n## Anything\n' },
            file: 'notes.md',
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

describe('tooling: spec section check (standards/spec-format.md)', () => {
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
