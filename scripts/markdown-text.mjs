/** Text helpers shared by the remark lint plugins, so that every document is measured the same way. */

/** Plain text of a node: text and inline code, joined without separators; list items with spaces. */
export function textOf(node) {
    if ('value' in node && (node.type === 'text' || node.type === 'inlineCode')) {
        return node.value;
    }
    return (node.children ?? [])
        .map((child) => textOf(child))
        .join(node.type === 'list' ? ' ' : '');
}

/**
 * Words in the given nodes, as standards/spec-format.md defines a page: tokens that contain a letter
 * or a digit. Front matter, HTML and Mermaid diagrams are not counted.
 */
export function countWords(nodes) {
    const text = nodes
        .filter(
            (node) => node.type !== 'yaml' && !(node.type === 'code' && node.lang === 'mermaid'),
        )
        .map((node) => blockText(node))
        .join(' ');
    return text.split(/\s+/).filter((token) => /[\p{L}\p{N}]/u.test(token)).length;
}

function blockText(node) {
    if (
        'value' in node &&
        (node.type === 'text' || node.type === 'inlineCode' || node.type === 'code')
    ) {
        return node.value;
    }
    return (node.children ?? []).map((child) => blockText(child)).join(' ');
}
