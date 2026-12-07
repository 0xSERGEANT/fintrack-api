/**
 * Writes the commit sha that `/version` returns: `node scripts/write-build-info.mjs [--out FILE]`.
 *
 * Runs at build time (`make generate`, `pnpm install`), so the running application never reads
 * `.git`: a container image without it still knows which commit it was built from. The sha comes
 * from the `GIT_SHA` environment variable (CI, Docker builds) or else from `git rev-parse HEAD`.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const DEFAULT_OUT = 'src/health/build-info.generated.ts';
const SHA = /^[0-9a-f]{40}$/;

function fail(message) {
    console.error(`write-build-info: ${message}`);
    process.exit(1);
}

const outIndex = process.argv.indexOf('--out');
const out = outIndex === -1 ? DEFAULT_OUT : process.argv[outIndex + 1];
if (out === undefined) {
    fail('--out needs a file');
}

const sha = (
    process.env.GIT_SHA ??
    spawnSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).stdout ??
    ''
)
    .trim()
    .toLowerCase();
if (!SHA.test(sha)) {
    fail('no commit sha: set GIT_SHA to the 40-character sha, or build inside a git checkout');
}

fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(
    out,
    `// Written by scripts/write-build-info.mjs at build time; not in git.\nexport const BUILD_SHA = '${sha}';\n`,
);
