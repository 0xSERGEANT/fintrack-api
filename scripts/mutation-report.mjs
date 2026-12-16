/**
 * The coverage and mutation sections of `make report` for a spec that names `make mutation`
 * (T3-AC-6). The numbers of this run come from the reports of Vitest and Stryker; the numbers
 * before the tests of the task, and the class, reason and action of every mutant, come from
 * docs/#N/mutants.json. Nothing is classified here.
 */
import path from 'node:path';
import { CRITICAL_FILES } from './critical-files.mjs';

const COVERAGE = 'reports/coverage/coverage-summary.json';
const MUTATION = 'reports/mutation/mutation.json';
const CLASSES = ['Real gap', 'Equivalent', 'Acceptable'];
const KILLED = ['Killed', 'Timeout'];
const ALIVE = ['Survived', 'NoCoverage'];
const MAX_CODE = 48;

const percent = (value) => `${value.toFixed(2)} %`;

const keyOf = (file, line, column, end, mutator, replacement) =>
    JSON.stringify([file, line, column, end, mutator, replacement]);

/** The text of a mutant as inline code that is safe inside a table cell. */
function code(text) {
    const flat = text.replace(/\s+/g, ' ').trim();
    const short = flat.length > MAX_CODE ? `${flat.slice(0, MAX_CODE - 3)}...` : flat;
    const longest = Math.max(0, ...(short.match(/`+/g) ?? []).map((run) => run.length));
    const fence = '`'.repeat(longest + 1);
    const pad = longest === 0 ? '' : ' ';
    return `${fence}${pad}${short.replaceAll('|', '\\|')}${pad}${fence}`;
}

function original(lines, { start, end }) {
    const part = lines.slice(start.line - 1, end.line);
    part[part.length - 1] = part[part.length - 1].slice(0, end.column - 1);
    part[0] = part[0].slice(start.column - 1);
    return part.join(' ');
}

function mutantsOf(report) {
    return Object.entries(report.files).flatMap(([file, { source, mutants }]) => {
        const lines = source.split(/\r?\n/);
        return mutants.map((mutant) => {
            const { start, end } = mutant.location;
            return {
                file,
                line: start.line,
                column: start.column,
                mutator: mutant.mutatorName,
                replacement: mutant.replacement ?? '',
                status: mutant.status,
                original: original(lines, mutant.location),
                key: keyOf(
                    file,
                    start.line,
                    start.column,
                    `${String(end.line)}:${String(end.column)}`,
                    mutant.mutatorName,
                    mutant.replacement ?? '',
                ),
            };
        });
    });
}

function scoreOf({ killed, timeout, survived, noCoverage }) {
    return (100 * (killed + timeout)) / (killed + timeout + survived + noCoverage);
}

/** Counts of a run, over the statuses that enter the score. */
function countsOf(mutants) {
    const count = (status) => mutants.filter((mutant) => mutant.status === status).length;
    return {
        killed: count('Killed'),
        timeout: count('Timeout'),
        survived: count('Survived'),
        noCoverage: count('NoCoverage'),
    };
}

function coverageSection(read, root, before) {
    const summary = JSON.parse(read(COVERAGE));
    const byFile = new Map(
        Object.entries(summary).map(([name, entry]) => [
            path.relative(root, name).replaceAll('\\', '/'),
            entry.branches,
        ]),
    );
    const overall = summary.total.branches;
    const rows = CRITICAL_FILES.map((file) => {
        const now = byFile.get(file);
        const then = before.files[file] ?? before.otherFiles;
        return `| \`${file}\` | ${percent(then)} | ${now ? `${percent(now.pct)} (${String(now.covered)}/${String(now.total)})` : 'not measured'} |`;
    });
    return {
        overall: percent(overall.pct),
        lines: [
            '## Branch coverage',
            '',
            `Critical files of the spec, measured by \`make coverage\`. Before: commit \`${before.commit}\`, without the tests of this task.`,
            '',
            '| File | Before | After |',
            '| --- | --- | --- |',
            ...rows,
            `| **Overall** | ${percent(before.overall)} | ${percent(overall.pct)} (${String(overall.covered)}/${String(overall.total)}) |`,
            '',
        ],
    };
}

/**
 * Builds the sections and says what keeps T3-AC-6 from holding: a mutant that is alive and has
 * no class, an entry that matches no mutant, or a real gap that no test closed.
 */
export function mutationReport({ read, root, file }) {
    const { before, groups } = JSON.parse(read(file));
    const mutants = mutantsOf(JSON.parse(read(MUTATION)));
    const byKey = new Map(mutants.map((mutant) => [mutant.key, mutant]));

    const problems = [];
    const classified = new Set();
    const rows = [];
    for (const group of groups) {
        if (!CLASSES.includes(group.class)) {
            problems.push(`unknown class "${group.class}"`);
        }
        for (const entry of group.mutants) {
            const key = keyOf(
                entry.file,
                entry.line,
                entry.column,
                entry.end,
                entry.mutator,
                entry.replacement,
            );
            const where = `${entry.file}:${String(entry.line)} ${entry.mutator}`;
            const mutant = byKey.get(key);
            if (!mutant) {
                problems.push(`classified mutant not in this run: ${where}`);
                continue;
            }
            classified.add(key);
            if (group.class === 'Real gap' && !KILLED.includes(mutant.status)) {
                problems.push(`real gap still alive: ${where}`);
            }
            rows.push({ ...mutant, ...group });
        }
    }
    for (const mutant of mutants) {
        if (ALIVE.includes(mutant.status) && !classified.has(mutant.key)) {
            problems.push(
                `not classified: ${mutant.file}:${String(mutant.line)} ${mutant.mutator}`,
            );
        }
    }
    rows.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line || a.column - b.column);

    const after = countsOf(mutants);
    const coverage = coverageSection(read, root, before.coverage);
    const score = percent(scoreOf(after));
    const table = (label, key) =>
        `| ${label} | ${String(before.mutation[key])} | ${String(after[key])} |`;
    const lines = [
        ...coverage.lines,
        '## Mutation testing',
        '',
        `\`make mutation\` on the critical files, unit and property tests (ADR 0012). Before: the first run, commit \`${before.mutation.commit}\`.`,
        '',
        '| Mutants | Before | After |',
        '| --- | --- | --- |',
        table('Killed', 'killed'),
        table('Timed out', 'timeout'),
        table('Survived', 'survived'),
        table('No coverage', 'noCoverage'),
        `| **Score** | ${percent(scoreOf(before.mutation))} | ${score} |`,
        '',
        '### Classification',
        '',
        `Every mutant that the first run did not kill: ${CLASSES.map((name) => `${String(rows.filter((row) => row.class === name).length)} ${name.toLowerCase()}`).join(', ')}.`,
        '',
        '| Mutant | File:line | Mutator | Class | Reason | Action |',
        '| --- | --- | --- | --- | --- | --- |',
        ...rows.map(
            (row) =>
                `| ${code(row.original)} to ${code(row.replacement || '(removed)')} | \`${row.file.replace(/^src\//, '')}:${String(row.line)}\` | ${row.mutator} | ${row.class} | ${row.reason} | ${row.action}; now ${KILLED.includes(row.status) ? 'killed' : 'alive'} |`,
        ),
        '',
        ...(problems.length > 0
            ? ['### Problems of the classification', '', ...problems.map((text) => `- ${text}`), '']
            : []),
    ];
    return {
        lines,
        problems,
        summary: `Overall branch coverage: **${coverage.overall}**. Mutation score: **${score}**.`,
    };
}
