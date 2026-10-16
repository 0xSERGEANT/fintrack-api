// Staged files only. Checks report problems instead of fixing them, so a commit never contains
// changes the author did not review; run `make format` to fix formatting.
export default {
    '*.{ts,js,mjs,cjs}': ['prettier --check', 'eslint --max-warnings=0 --no-warn-ignored'],
    '*.sh': ['shellcheck --severity=style'],
    // Husky hooks have no shebang or extension; they run with sh.
    '.husky/{pre-commit,commit-msg,pre-push}': ['shellcheck --severity=style --shell=sh'],
    '*.md': ['prettier --check', 'remark --frail --quiet --no-stdout --silently-ignore'],
    '*.{json,yml,yaml}': ['prettier --check'],
};
