/**
 * Checks `spec.md` against standards/spec-format.md. Other files are ignored.
 *
 * - SF-1: every `##` section is `## Task #N - <title>`, right after `<a id="task-N"></a>`, and
 *   tasks are numbered 1, 2, 3, ...
 * - SF-2: a section has at most MAX_WORDS words (Mermaid diagrams not counted).
 * - SF-3: `###` subsections start with "What and why", end with "Out of scope" and
 *   "Acceptance criteria", and have at least one design subsection in between.
 * - SF-5: each criterion starts with a bold `TN-AC-M` of its own task, numbers run 1, 2, 3, ...,
 *   and it has a line `Verified by: test | hook | make target(s) ...`.
 * - SF-7: a criterion `TN-AC-M-revK` keeps the old wording struck through and links the audit
 *   section `audit.md#task-N`.
 */
import path from 'node:path';
import { countWords, textOf } from './markdown-text.mjs';

const TASK_ANCHOR = /^<a\s+id="task-(\d+)"\s*>/;
const TASK_HEADING = /^Task #(\d+) - \S/;
const FIRST = 'What and why';
const LAST = ['Out of scope', 'Acceptance criteria'];
const CRITERION_ID = /^T(\d+)-AC-(\d+)(-rev\d+)?$/;
const VERIFIED_BY = /(?:^|\n)\s*Verified by: (?:test|hook|make targets?) \S/;
const STRUCK_THROUGH = /~~[^~]+~~/;
const MAX_WORDS = 600;

export default function remarkSpecLint() {
    return (tree, file) => {
        if (!file.path || path.basename(file.path) !== 'spec.md') {
            return;
        }
        const report = (rule, reason, node) => {
            file.message(`${rule}: ${reason}`, node);
        };
        sections(tree).forEach((section, index) => {
            const task = checkHeading(section, index + 1, report);
            const words = countWords([section.heading, ...section.body]);
            if (words > MAX_WORDS) {
                report(
                    'SF-2',
                    `section has ${words} words, the limit is ${MAX_WORDS}`,
                    section.heading,
                );
            }
            checkSubsections(section, report);
            checkCriteria(section, task, report);
        });
    };
}

/** `##` sections; the anchor paragraph before each heading belongs to that heading. */
function sections(tree) {
    const result = [];
    tree.children.forEach((node, index) => {
        if (node.type === 'heading' && node.depth === 2) {
            result.push({ heading: node, anchor: anchorBefore(tree.children, index), body: [] });
        } else if (result.length > 0 && !isAnchor(node)) {
            result[result.length - 1].body.push(node);
        }
    });
    return result;
}

function anchorBefore(children, index) {
    const previous = children[index - 1];
    return previous && isAnchor(previous)
        ? TASK_ANCHOR.exec(previous.children[0].value)[1]
        : undefined;
}

function isAnchor(node) {
    return (
        node.type === 'paragraph' &&
        node.children[0]?.type === 'html' &&
        TASK_ANCHOR.test(node.children[0].value)
    );
}

function checkHeading({ heading, anchor }, expected, report) {
    const match = TASK_HEADING.exec(textOf(heading));
    if (!match) {
        report('SF-1', `"## ${textOf(heading)}" must be "## Task #N - <title>"`, heading);
        return undefined;
    }
    const task = match[1];
    if (Number(task) !== expected) {
        report(
            'SF-1',
            `tasks are numbered in order: expected Task #${String(expected)}, found #${task}`,
            heading,
        );
    }
    if (anchor !== task) {
        report('SF-1', `"Task #${task}" needs <a id="task-${task}"></a> right before it`, heading);
    }
    return task;
}

function checkSubsections({ heading, body }, report) {
    const titles = body.filter((node) => node.type === 'heading' && node.depth === 3).map(textOf);
    const ok =
        titles.length >= 2 + LAST.length &&
        titles[0] === FIRST &&
        titles.slice(-LAST.length).join('|') === LAST.join('|');
    if (!ok) {
        report(
            'SF-3',
            `subsections must be "${FIRST}", at least one design subsection, ${LAST.map((t) => `"${t}"`).join(', ')}; found: ${titles.join(', ')}`,
            heading,
        );
    }
}

function checkCriteria({ heading, body }, task, report) {
    const start = body.findIndex(
        (node) => node.type === 'heading' && node.depth === 3 && textOf(node) === LAST[1],
    );
    const list =
        start === -1 ? undefined : body.slice(start + 1).find((node) => node.type === 'list');
    if (!list) {
        report('SF-5', 'Acceptance criteria must be a list of criteria', heading);
        return;
    }
    const numbers = [];
    for (const item of list.children) {
        const first = item.children[0]?.children?.[0];
        const id = first?.type === 'strong' ? textOf(first) : '';
        const match = CRITERION_ID.exec(id);
        if (!match) {
            report(
                'SF-5',
                `criterion must start with a bold ID such as **T${task ?? 'N'}-AC-1**`,
                item,
            );
            continue;
        }
        if (task !== undefined && match[1] !== task) {
            report('SF-5', `${id} is listed under Task #${task}`, item);
        }
        numbers.push(Number(match[2]));
        const text = textOf(item);
        if (!VERIFIED_BY.test(text)) {
            report('SF-5', `${id} needs a line "Verified by: test | hook | make target ..."`, item);
        }
        if (match[3] && (!STRUCK_THROUGH.test(text) || !linksAudit(item, match[1]))) {
            report(
                'SF-7',
                `${id} must keep the old wording ~~struck through~~ and link audit.md#task-${match[1]}`,
                item,
            );
        }
    }
    numbers.forEach((number, index) => {
        if (number !== index + 1) {
            report(
                'SF-5',
                `criteria are numbered 1, 2, 3, ...: expected ${String(index + 1)}, found ${String(number)}`,
                list,
            );
        }
    });
}

function linksAudit(node, task) {
    if (node.type === 'link' && new RegExp(`(?:^|/)audit\\.md#task-${task}$`).test(node.url)) {
        return true;
    }
    return (node.children ?? []).some((child) => linksAudit(child, task));
}
