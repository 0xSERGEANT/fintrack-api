import remarkValidateLinks from 'remark-validate-links';
import remarkHtmlAnchors from './scripts/remark-html-anchors.mjs';

export default {
    // remarkHtmlAnchors must run first so that its anchors are known when links are validated.
    plugins: [remarkHtmlAnchors, remarkValidateLinks],
};
