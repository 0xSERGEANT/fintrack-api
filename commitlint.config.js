export default {
    extends: ['@commitlint/config-conventional'],
    // The default ignores would let `fixup!`, `squash!` and `Revert …` through (T4-AC-3). Merge
    // commits are left out by their parents, not by their message: see `make commits` and the hook.
    defaultIgnores: false,
};
