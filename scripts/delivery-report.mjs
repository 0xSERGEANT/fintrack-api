/**
 * The part of `make report` for a spec about CI/CD: what GitHub and staging show. It reads only:
 * the ruleset and the last run of CI on main through `gh`, and the results that `make ci-demo`
 * (it pushes, so a report never runs it) and `make staging-check` wrote into reports/.
 */
import fs from 'node:fs';
import path from 'node:path';
import { gh, lastMainRun } from './gh.mjs';

/** The targets of criteria that the report does not run: it reads what they left behind. */
export const EVIDENCE_TARGETS = ['ci-demo', 'protect'];

const RULESET = '.github/rulesets/main.json';
const DEMO = 'reports/ci-demo.txt';
const DEPLOY = 'reports/deploy.txt';

const mark = (ok) => (ok ? 'PASS' : 'FAIL');
const cell = (text) => text.replaceAll('|', '\\|');

const contexts = (ruleset) =>
    ruleset.rules.find((rule) => rule.type === 'required_status_checks')?.parameters
        .required_status_checks ?? [];

/** A value with keys and lists in one order, so that two of them compare as text. */
function canonical(value) {
    if (Array.isArray(value)) {
        return `[${value.map(canonical).sort().join()}]`;
    }
    if (value !== null && typeof value === 'object') {
        const keys = Object.keys(value).sort();
        return `{${keys.map((key) => `${key}:${canonical(value[key])}`).join()}}`;
    }
    return JSON.stringify(value);
}

/** What the file says about a ruleset, one entry for each thing that can differ. */
function settings(ruleset) {
    const { enforcement, target, conditions, bypass_actors: bypass } = ruleset;
    const entries = Object.entries({
        enforcement,
        target,
        conditions,
        bypass_actors: bypass ?? [],
    });
    for (const { type, parameters = {} } of ruleset.rules) {
        entries.push([type, 'present']);
        for (const [name, value] of Object.entries(parameters)) {
            entries.push([`${type}.${name}`, value]);
        }
    }
    return new Map(entries.map(([name, value]) => [name, canonical(value)]));
}

/** The names of the settings that the live ruleset and the file do not agree on. */
function differences(live, wanted) {
    const a = settings(live);
    const b = settings(wanted);
    return [...new Set([...a.keys(), ...b.keys()])].filter((name) => a.get(name) !== b.get(name));
}

/**
 * The live ruleset of main against the file of the repository: every rule parameter is the same, and
 * no other ruleset covers main.
 */
function protection(wanted) {
    try {
        const all = JSON.parse(gh(['api', 'repos/{owner}/{repo}/rulesets']));
        const id = all.find((ruleset) => ruleset.name === wanted.name)?.id;
        if (id === undefined) {
            throw new Error(`the repository has no ruleset ${wanted.name}`);
        }
        const live = JSON.parse(gh(['api', `repos/{owner}/{repo}/rulesets/${id}`]));
        const rules = JSON.parse(gh(['api', 'repos/{owner}/{repo}/rules/branches/main']));
        const others = [...new Set(rules.map((rule) => rule.ruleset_id))]
            .filter((other) => other !== id)
            .map((other) => all.find((ruleset) => ruleset.id === other)?.name ?? String(other));
        const differs = differences(live, wanted);
        const ok = differs.length === 0 && others.length === 0;
        const types = live.rules.map((rule) => rule.type).sort();
        const checks = contexts(live)
            .map((check) => check.context)
            .sort();
        return {
            ok,
            lines: [
                `- enforcement: ${live.enforcement}; bypass actors: ${(live.bypass_actors ?? []).length}`,
                `- rules: ${types.join(', ')}`,
                `- required checks: ${checks.join(', ')}`,
                `- differs from [${RULESET}](../../${RULESET}) in: ${differs.join(', ') || 'nothing'}`,
                `- other rulesets that cover \`main\`: ${others.join(', ') || 'none'}`,
                `- same as the file and alone: ${mark(ok)}`,
            ],
        };
    } catch (error) {
        return { ok: false, lines: [`FAIL: ${error.message}`] };
    }
}

/** The last run of CI on main: every required job but `commits`, which checks pull requests. */
function mainRun(wanted) {
    try {
        const run = lastMainRun();
        const jobs = new Map(run.jobs.map((job) => [job.name, job.conclusion]));
        const missing = contexts(wanted)
            .map((check) => check.context)
            .filter((name) => name !== 'commits' && jobs.get(name) !== 'success');
        const ok = run.conclusion === 'success' && missing.length === 0;
        return {
            ok,
            text: `last run of CI on main: ${mark(ok)}`,
            lines: [
                `[Last run of CI on main](${run.url}), sha \`${run.headSha.slice(0, 12)}\`: ${run.conclusion}.`,
                '',
                '| Job | Conclusion |',
                '| --- | --- |',
                ...[...jobs].map(([name, conclusion]) => `| \`${name}\` | ${conclusion} |`),
            ],
        };
    } catch (error) {
        return { ok: false, text: 'no run of CI on main', lines: [`FAIL: ${error.message}`] };
    }
}

export function deliveryReport({ root }) {
    const read = (file) =>
        fs.existsSync(path.join(root, file))
            ? fs.readFileSync(path.join(root, file), 'utf8').trimEnd().split('\n')
            : null;
    const wanted = JSON.parse(fs.readFileSync(path.join(root, RULESET), 'utf8'));
    const ruleset = protection(wanted);
    const run = mainRun(wanted);

    const demo = read(DEMO);
    const demoOk =
        demo !== null &&
        demo.includes('result: PASS') &&
        !demo.some((line) => line.startsWith('FAIL'));
    const violations = (demo ?? [])
        .map((line) => /^(PASS|FAIL) {2}(\S+) -> job (\S+) (.*): (https:\S+)$/.exec(line))
        .filter(Boolean);
    const refusals = (demo ?? []).filter((line) => /-> (refused|accepted)/.test(line));
    const deploy = read(DEPLOY);

    return {
        mainRun: run,
        results: new Map([
            ['ci-demo', { ok: demoOk, seconds: 0 }],
            ['protect', { ok: ruleset.ok, seconds: 0 }],
        ]),
        ok: demoOk && ruleset.ok && run.ok,
        lines: [
            '## CI on main',
            '',
            ...run.lines,
            '',
            `## make ci-demo: ${mark(demoOk)}`,
            '',
            ...(demo === null
                ? [`FAIL: ${DEMO} not found; run \`make ci-demo\`.`]
                : [
                      '| Violation | Job | Result | Run |',
                      '| --- | --- | --- | --- |',
                      ...violations.map(
                          ([, result, violation, job, , url]) =>
                              `| ${violation} | \`${job}\` | ${result} | [run](${url}) |`,
                      ),
                      '',
                      '```text',
                      ...refusals.map(cell),
                      '```',
                  ]),
            '',
            '## Ruleset of main',
            '',
            ...ruleset.lines,
            '',
            '## Deployment',
            '',
            ...(deploy === null
                ? [`FAIL: ${DEPLOY} not found; run \`make staging-check\`.`]
                : ['```text', ...deploy, '```']),
            '',
        ],
    };
}
