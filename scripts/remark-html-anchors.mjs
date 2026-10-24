/**
 * Exposes HTML anchors such as `<a id="task-1"></a>` to remark-validate-links, which otherwise
 * only knows heading slugs. Task sections in spec.md, audit.md, DEFENSE.md and report.md are
 * linked through these anchors.
 *
 * A standalone `<a id="x"></a>` line is parsed as inline HTML, where the opening and closing
 * tags are separate nodes, so only the opening tag is matched.
 */
const ANCHOR = /^<a\s+(?:id|name)="([^"]+)"\s*>/;

export default function remarkHtmlAnchors() {
    return (tree) => {
        walk(tree);
    };
}

function walk(node) {
    if (node.type === 'html') {
        const id = ANCHOR.exec(node.value)?.[1];
        if (id) {
            node.data = { ...node.data, id };
        }
    }
    for (const child of node.children ?? []) {
        walk(child);
    }
}
