// Staged files only. Checks report problems instead of fixing them, so a commit never contains
// changes the author did not review; run `make format` to fix formatting.
// Groups run concurrently and a file can match several groups. That is safe only because no
// task writes files.
export default {
    '*.{ts,js,mjs,cjs,md,json,yml,yaml}': ['prettier --check'],
    '*.{ts,js,mjs,cjs}': ['eslint --max-warnings=0 --no-warn-ignored'],
    '*.md': ['remark --frail --quiet --no-stdout --silently-ignore'],
    '*.sh': ['shellcheck --severity=style'],
    // Husky hooks have no shebang or extension; they run with sh.
    '.husky/{pre-commit,commit-msg,pre-push}': ['shellcheck --severity=style --shell=sh'],
};
