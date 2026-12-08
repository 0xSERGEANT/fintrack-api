import remarkFrontmatter from 'remark-frontmatter';
import remarkValidateLinks from 'remark-validate-links';
import remarkAdrLint from './scripts/remark-adr-lint.mjs';
import remarkSpecLint from './scripts/remark-spec-lint.mjs';

export default {
    // remarkFrontmatter must come first so that ADR front matter is parsed as YAML.
    plugins: [
        remarkFrontmatter,
        // Links are relative; without a repository the check needs no git remote.
        [remarkValidateLinks, { repository: false }],
        remarkAdrLint,
        remarkSpecLint,
    ],
};
