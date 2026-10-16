// Staged files only. Checks report problems instead of fixing them, so a commit never contains
// changes the author did not review; run `make format` to fix formatting.
export default {
    '*.{ts,js,mjs,cjs}': ['prettier --check', 'eslint --max-warnings=0 --no-warn-ignored'],
    '*.md': ['prettier --check', 'remark --frail --quiet --no-stdout --silently-ignore'],
    '*.{json,yml,yaml}': ['prettier --check'],
};
