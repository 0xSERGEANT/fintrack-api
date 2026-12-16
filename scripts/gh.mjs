/** Read-only calls of the GitHub CLI for `make staging-check` and `make report`. */
import { spawnSync } from 'node:child_process';

/** The output of `gh <args>`; throws with what gh says when it fails or is not installed. */
export function gh(args) {
    const result = spawnSync('gh', args, { encoding: 'utf8' });
    if (result.status !== 0) {
        const reason = result.error?.message ?? result.stderr.trim();
        throw new Error(`gh ${args.slice(0, 2).join(' ')}: ${reason}`);
    }
    return result.stdout.trim();
}

/** The last completed run of CI for a push to main, with its jobs. */
export function lastMainRun() {
    const [run] = JSON.parse(
        gh([
            'run',
            'list',
            '--workflow=ci.yml',
            '--branch=main',
            '--event=push',
            '--status=completed',
            '--limit=1',
            '--json=databaseId,headSha,url,conclusion',
        ]),
    );
    if (run === undefined) {
        throw new Error('no completed run of CI on main yet');
    }
    const { jobs } = JSON.parse(gh(['run', 'view', String(run.databaseId), '--json=jobs']));
    return { ...run, jobs };
}
