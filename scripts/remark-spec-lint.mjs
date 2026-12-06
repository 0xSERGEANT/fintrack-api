/**
 * Checks `docs/#N/spec.md` against standards/spec-format.md. Other files are ignored.
 *
 * - SF-1: the only `#` heading is `# Task #N - <title>`, and N is the number of the folder.
 * - SF-2: the file has at most MAX_WORDS words (Mermaid diagrams not counted).
 * - SF-3: `##` subsections start with "What and why", end with "Out of scope" and
 *   "Acceptance criteria", and have at least one design subsection in between. Until the criteria
 *   commit (SF-6) the spec is a draft and ends with "Out of scope"; `make report` fails on a spec
 *   without criteria, so a draft cannot be defended.
 * - SF-5: each criterion starts with a bold `TN-AC-M` of its own task, numbers run 1, 2, 3, ...,
 *   and it has a line `Verified by: test | hook | make target(s) ...`.
 * - SF-7: a criterion `TN-AC-M-revK` keeps the old wording struck through and links the audit (`../%23N/audit.md`).
 */
import path from 'node:path';
import { countWords, textOf } from './markdown-text.mjs';

const SPEC_PATH = /(?:^|\/)docs\/#(\d+)\/spec\.md$/;
const TASK_HEADING = /^Task #(\d+) - \S/;
const FIRST = 'What and why';
const LAST = ['Out of scope', 'Acceptance criteria'];
const CRITERION_ID = /^T(\d+)-AC-(\d+)(-rev\d+)?$/;
const VERIFIED_BY = /(?:^|\n)\s*Verified by: (?:test|hook|make targets?) \S/;
const STRUCK_THROUGH = /~~[^~]+~~/;
const MAX_WORDS = 600;

export default function remarkSpecLint() {
    return (tree, file) => {
        const task = SPEC_PATH.exec((file.path ?? '').split(path.sep).join('/'))?.[1];
        if (task === undefined) {
            return;
        }
        const report = (rule, reason, node) => {
            file.message(`${rule}: ${reason}`, node);
        };
        const heading = checkHeading(tree, task, report);
        const words = countWords(tree.children);
        if (words > MAX_WORDS) {
            report('SF-2', `file has ${words} words, the limit is ${MAX_WORDS}`, heading ?? tree);
        }
        const draft = !subsections(tree).some((node) => textOf(node) === LAST[1]);
        checkSubsections(tree, draft, report);
        if (!draft) {
            checkCriteria(tree, task, report);
        }
    };
}

function checkHeading(tree, task, report) {
    const headings = tree.children.filter((node) => node.type === 'heading' && node.depth === 1);
    const heading = headings[0];
    const match = heading ? TASK_HEADING.exec(textOf(heading)) : null;
    if (headings.length !== 1 || !match) {
        report('SF-1', 'the only "#" heading must be "# Task #N - <title>"', heading ?? tree);
    } else if (match[1] !== task) {
        report('SF-1', `"Task #${match[1]}" is in the folder docs/#${task}`, heading);
    }
    return heading;
}

const subsections = (tree) =>
    tree.children.filter((node) => node.type === 'heading' && node.depth === 2);

function checkSubsections(tree, draft, report) {
    const titles = subsections(tree).map(textOf);
    const tail = draft ? LAST.slice(0, 1) : LAST;
    const ok =
        titles.length >= 2 + tail.length &&
        titles[0] === FIRST &&
        titles.slice(-tail.length).join('|') === tail.join('|') &&
        !titles.slice(1, -tail.length).some((title) => LAST.includes(title));
    if (!ok) {
        report(
            'SF-3',
            `subsections must be "${FIRST}", at least one design subsection, ${tail.map((t) => `"${t}"`).join(', ')}; found: ${titles.join(', ')}`,
            tree,
        );
    }
}

function checkCriteria(tree, task, report) {
    const start = tree.children.findIndex(
        (node) => node.type === 'heading' && node.depth === 2 && textOf(node) === LAST[1],
    );
    const list =
        start === -1
            ? undefined
            : tree.children.slice(start + 1).find((node) => node.type === 'list');
    if (!list) {
        report('SF-5', 'Acceptance criteria must be a list of criteria', tree);
        return;
    }
    const numbers = [];
    for (const item of list.children) {
        const first = item.children[0]?.children?.[0];
        const id = first?.type === 'strong' ? textOf(first) : '';
        const match = CRITERION_ID.exec(id);
        if (!match) {
            report('SF-5', `criterion must start with a bold ID such as **T${task}-AC-1**`, item);
            continue;
        }
        if (match[1] !== task) {
            report('SF-5', `${id} is listed under Task #${task}`, item);
        }
        numbers.push(Number(match[2]));
        const text = textOf(item);
        if (!VERIFIED_BY.test(text)) {
            report('SF-5', `${id} needs a line "Verified by: test | hook | make target ..."`, item);
        }
        if (match[3] && (!STRUCK_THROUGH.test(text) || !linksAudit(item))) {
            report(
                'SF-7',
                `${id} must keep the old wording ~~struck through~~ and link the audit`,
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

function linksAudit(node) {
    if (node.type === 'link' && /(?:^|\/)audit\.md$/.test(node.url)) {
        return true;
    }
    return (node.children ?? []).some((child) => linksAudit(child));
}
