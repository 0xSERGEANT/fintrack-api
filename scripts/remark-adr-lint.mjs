/**
 * Checks ADR files (`adr/*.md`) against standards/adr-template.md. Other files are ignored.
 *
 * - ADR-1: file name `NNNN-kebab-case-title.md`, number unique and following the previous ADR.
 * - ADR-2: front matter with a valid status and date, an `# NNNN Title` heading with the file's
 *   number, exactly the template sections in order, and at most MAX_WORDS words.
 * - ADR-3: at least MIN_OPTIONS considered options, and the chosen option is one of them.
 * - ADR-5: a superseded ADR names an ADR that exists.
 *
 * Needs remark-frontmatter to run first, so that the front matter is a `yaml` node.
 */
import fs from 'node:fs';
import path from 'node:path';

const FILE_NAME = /^(\d{4})-[a-z0-9]+(?:-[a-z0-9]+)*\.md$/;
const SECTIONS = [
    'Context and Problem Statement',
    'Decision Drivers',
    'Considered Options',
    'Decision Outcome',
    'Consequences',
    'Confirmation',
];
const STATUS = /^(?:proposed|accepted|superseded by (\d{4}))$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const CHOSEN = /Chosen option: "([^"]+)"/;
const MAX_WORDS = 600;
const MIN_OPTIONS = 3;

export default function remarkAdrLint() {
    return (tree, file) => {
        if (!file.path) {
            return;
        }
        const absolute = path.resolve(file.cwd, file.path);
        const dir = path.dirname(absolute);
        if (path.basename(dir) !== 'adr' || path.extname(absolute) !== '.md') {
            return;
        }
        const report = (rule, reason, node) => {
            file.message(`${rule}: ${reason}`, node);
        };

        const number = checkFileName(path.basename(absolute), dir, report);
        checkFrontMatter(tree, dir, report);
        checkHeadings(tree, number, report);
        checkOptions(tree, report);
        const words = countWords(tree);
        if (words > MAX_WORDS) {
            report('ADR-2', `${words} words, the limit is ${MAX_WORDS} (one page)`);
        }
    };
}

function checkFileName(name, dir, report) {
    const match = FILE_NAME.exec(name);
    if (!match) {
        report('ADR-1', `file name "${name}" must be NNNN-kebab-case-title.md`);
        return undefined;
    }
    const number = match[1];
    const sameNumber = fs.readdirSync(dir).filter((other) => other.startsWith(`${number}-`));
    if (sameNumber.length > 1) {
        report('ADR-1', `number ${number} is used by ${sameNumber.join(', ')}`);
    }
    const previous = String(Number(number) - 1).padStart(4, '0');
    if (
        number !== '0001' &&
        !fs.readdirSync(dir).some((other) => other.startsWith(`${previous}-`))
    ) {
        report('ADR-1', `numbers are sequential, but ADR ${previous} does not exist`);
    }
    return number;
}

function checkFrontMatter(tree, dir, report) {
    const yaml = tree.children[0]?.type === 'yaml' ? tree.children[0] : undefined;
    if (!yaml) {
        report('ADR-2', 'front matter with status and date is missing');
        return;
    }
    const fields = Object.fromEntries(
        yaml.value
            .split('\n')
            // `key: value  # comment`; the comment is not part of the value.
            .map((line) => /^(\w+):\s*(.*?)\s*(?:#.*)?$/.exec(line))
            .filter(Boolean)
            .map((match) => [match[1], match[2]]),
    );
    const status = STATUS.exec(fields.status ?? '');
    if (!status) {
        report(
            'ADR-2',
            `status "${fields.status ?? ''}" must be proposed, accepted or superseded by NNNN`,
            yaml,
        );
    } else if (
        status[1] &&
        !fs.readdirSync(dir).some((other) => other.startsWith(`${status[1]}-`))
    ) {
        report('ADR-5', `superseded by ${status[1]}, but no such ADR exists`, yaml);
    }
    if (!DATE.test(fields.date ?? '')) {
        report('ADR-2', `date "${fields.date ?? ''}" must be YYYY-MM-DD`, yaml);
    }
}

function checkHeadings(tree, number, report) {
    const titles = tree.children.filter((node) => node.type === 'heading' && node.depth === 1);
    if (titles.length !== 1) {
        report('ADR-2', `expected one "# NNNN Title" heading, found ${titles.length}`);
    } else if (number && !textOf(titles[0]).startsWith(`${number} `)) {
        report('ADR-2', `title must start with the file number ${number}`, titles[0]);
    }
    const sections = tree.children
        .filter((node) => node.type === 'heading' && node.depth === 2)
        .map((node) => textOf(node));
    if (sections.join('|') !== SECTIONS.join('|')) {
        report(
            'ADR-2',
            `sections must be, in order: ${SECTIONS.join(', ')}; found: ${sections.join(', ')}`,
        );
    }
}

function checkOptions(tree, report) {
    const options = sectionNodes(tree, 'Considered Options').find((node) => node.type === 'list');
    const labels = (options?.children ?? []).map((item) => textOf(item).split(' - ')[0].trim());
    if (labels.length < MIN_OPTIONS) {
        report(
            'ADR-3',
            `${labels.length} considered options listed, at least ${MIN_OPTIONS} required`,
            options,
        );
    }
    const outcome = sectionNodes(tree, 'Decision Outcome')
        .map((node) => textOf(node))
        .join(' ');
    const chosen = CHOSEN.exec(outcome)?.[1];
    if (!chosen) {
        report('ADR-3', 'Decision Outcome must state: Chosen option: "<option>"');
    } else if (!labels.includes(chosen)) {
        report('ADR-3', `chosen option "${chosen}" is not one of the considered options`);
    }
}

/** Top-level nodes between the `## heading` and the next `##` heading. */
function sectionNodes(tree, heading) {
    const start = tree.children.findIndex(
        (node) => node.type === 'heading' && node.depth === 2 && textOf(node) === heading,
    );
    if (start === -1) {
        return [];
    }
    const rest = tree.children.slice(start + 1);
    const end = rest.findIndex((node) => node.type === 'heading' && node.depth <= 2);
    return end === -1 ? rest : rest.slice(0, end);
}

function textOf(node) {
    if ('value' in node && (node.type === 'text' || node.type === 'inlineCode')) {
        return node.value;
    }
    return (node.children ?? [])
        .map((child) => textOf(child))
        .join(node.type === 'list' ? ' ' : '');
}

/** Same measure as the spec format: tokens with a letter or digit, code and front matter excluded. */
function countWords(tree) {
    const text = tree.children
        .filter((node) => node.type !== 'yaml' && node.type !== 'code')
        .map((node) => blockText(node))
        .join(' ');
    return text.split(/\s+/).filter((token) => /[\p{L}\p{N}]/u.test(token)).length;
}

function blockText(node) {
    if ('value' in node && (node.type === 'text' || node.type === 'inlineCode')) {
        return node.value;
    }
    return (node.children ?? []).map((child) => blockText(child)).join(' ');
}
