import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const ROOT = path.resolve(import.meta.dirname, '../..');
const REMARK_CLI = path.join(ROOT, 'node_modules/remark-cli/cli.js');

interface AdrParts {
    frontMatter: string;
    title: string;
    sections: string[];
    options: string[];
    outcome: string;
    extraWords: number;
}

const VALID: AdrParts = {
    // Same as the template, including its YAML comment.
    frontMatter: 'status: accepted # proposed | accepted | superseded by NNNN\ndate: 2026-10-18',
    title: '0001 Use a framework',
    sections: [
        'Context and Problem Statement',
        'Decision Drivers',
        'Considered Options',
        'Decision Outcome',
        'Consequences',
        'Confirmation',
    ],
    options: ['Option A - first', 'Option B - second', 'Option C - third'],
    outcome: 'Chosen option: "Option A", because it fits.',
    extraWords: 0,
};

function adr(overrides: Partial<AdrParts> = {}): string {
    const parts = { ...VALID, ...overrides };
    const body = parts.sections.map((section) => {
        if (section === 'Considered Options') {
            return `## ${section}\n\n${parts.options.map((option, i) => `${String(i + 1)}. ${option}`).join('\n')}\n`;
        }
        if (section === 'Decision Outcome') {
            return `## ${section}\n\n${parts.outcome}\n`;
        }
        return `## ${section}\n\nText.\n`;
    });
    const filler = parts.extraWords > 0 ? `\n${'word '.repeat(parts.extraWords).trim()}\n` : '';
    const frontMatter = parts.frontMatter ? `---\n${parts.frontMatter}\n---\n\n` : '';
    return `${frontMatter}# ${parts.title}\n${filler}\n${body.join('\n')}`;
}

/** Each case is a directory; the expected rule must be reported for exactly that file. */
const CASES: { name: string; files: Record<string, string>; file: string; rule: string | null }[] =
    [
        {
            name: 'complete ADR',
            files: { 'adr/0001-use-a-framework.md': adr() },
            file: 'adr/0001-use-a-framework.md',
            rule: null,
        },
        {
            name: 'file name not kebab-case',
            files: { 'adr/0001_Use.md': adr() },
            file: 'adr/0001_Use.md',
            rule: 'ADR-1',
        },
        {
            name: 'number used twice',
            files: { 'adr/0001-one.md': adr(), 'adr/0001-two.md': adr() },
            file: 'adr/0001-one.md',
            rule: 'ADR-1',
        },
        {
            name: 'no front matter',
            files: { 'adr/0001-x.md': adr({ frontMatter: '' }) },
            file: 'adr/0001-x.md',
            rule: 'ADR-2',
        },
        {
            name: 'unknown status',
            files: { 'adr/0001-x.md': adr({ frontMatter: 'status: done\ndate: 2026-10-18' }) },
            file: 'adr/0001-x.md',
            rule: 'ADR-2',
        },
        {
            name: 'title number differs from file',
            files: { 'adr/0001-a.md': adr(), 'adr/0002-x.md': adr() },
            file: 'adr/0002-x.md',
            rule: 'ADR-2',
        },
        {
            name: 'gap in numbering',
            files: { 'adr/0001-a.md': adr(), 'adr/0003-c.md': adr({ title: '0003 C' }) },
            file: 'adr/0003-c.md',
            rule: 'ADR-1',
        },
        {
            name: 'section missing',
            files: {
                'adr/0001-x.md': adr({
                    sections: VALID.sections.filter((s) => s !== 'Confirmation'),
                }),
            },
            file: 'adr/0001-x.md',
            rule: 'ADR-2',
        },
        {
            name: 'sections out of order',
            files: { 'adr/0001-x.md': adr({ sections: [...VALID.sections].reverse() }) },
            file: 'adr/0001-x.md',
            rule: 'ADR-2',
        },
        {
            name: 'longer than one page',
            files: { 'adr/0001-x.md': adr({ extraWords: 600 }) },
            file: 'adr/0001-x.md',
            rule: 'ADR-2',
        },
        {
            name: 'two options only',
            files: { 'adr/0001-x.md': adr({ options: VALID.options.slice(0, 2) }) },
            file: 'adr/0001-x.md',
            rule: 'ADR-3',
        },
        {
            name: 'chosen option not considered',
            files: { 'adr/0001-x.md': adr({ outcome: 'Chosen option: "Option Z", because.' }) },
            file: 'adr/0001-x.md',
            rule: 'ADR-3',
        },
        {
            name: 'superseded by a missing ADR',
            files: {
                'adr/0001-x.md': adr({
                    frontMatter: 'status: superseded by 0009\ndate: 2026-10-18',
                }),
            },
            file: 'adr/0001-x.md',
            rule: 'ADR-5',
        },
        {
            name: 'Markdown outside adr/',
            files: { 'docs/0001_notes.md': '# Notes\n' },
            file: 'docs/0001_notes.md',
            rule: null,
        },
    ];

/** remark's report and its messages grouped by file path relative to the work directory. */
let report: string;
let messages: Map<string, string[]>;
let workDir: string;

beforeAll(() => {
    workDir = mkdtempSync(path.join(tmpdir(), 'adr-lint-'));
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

describe('tooling: ADR structure check (standards/adr-template.md)', () => {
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
