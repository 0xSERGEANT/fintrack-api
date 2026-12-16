/**
 * Module boundaries of docs/#1/spec.md ("Modules and interaction", rules B1-B6) and of
 * docs/#2/spec.md ("Adapters and boundaries", rules B7-B9), enforced as
 * required by ADR 0003. Every rule is an error; `make deps-demo` breaks each one on purpose to show
 * that it fires. A unit is a domain module (src/modules/<name>/) or any other folder of src/, so a
 * new folder such as src/shared/ is a unit too (T1-AI-CUT-3). common has two public entries:
 * index.ts, and domain/index.ts for its kernel without NestJS.
 */

/** A unit and its public entries. */
const UNIT = '^src/(modules/[^/]+|(?!modules/)[^/]+)/';
const UNIT_INDEX = '^src/((modules/[^/]+|(?!modules/)[^/]+)/index|common/domain/index)\\.ts$';

/**
 * spec B6 (T1-STRUCT-2): the solid edges of the dependency graph in docs/#1/spec.md, as an
 * allow-list. budgets and statements have no edges and are checked by B3; nothing may import
 * transfers, which B4 checks; B6 leaves both cases out so that a violation breaks one rule only.
 */
const EDGES = {
    accounts: [],
    auth: ['users'],
    categories: [],
    transactions: ['accounts', 'categories'],
    transfers: ['accounts'],
    users: [],
};

const edgeRules = Object.entries(EDGES).map(([module, targets]) => ({
    name: `B6-${module}-imports-only-its-edges`,
    severity: 'error',
    comment: `docs/#1/spec.md B6: ${module} imports ${targets.length > 0 ? targets.join(' and ') : 'no other domain module'}`,
    from: { path: `^src/modules/${module}/` },
    to: {
        path: '^src/modules/',
        pathNot: `^src/modules/(${[module, ...targets, 'transfers'].join('|')})/`,
    },
}));

/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
    forbidden: [
        {
            // spec B1: a module imports another module only through its index.ts.
            name: 'B1-import-through-index',
            severity: 'error',
            comment:
                'docs/#1/spec.md B1: a module imports another module only through its index.ts',
            from: { path: UNIT },
            to: { path: UNIT, pathNot: ['^src/$1/', UNIT_INDEX] },
        },
        {
            // spec B1, for the application root (main.ts, app.module.ts, app.factory.ts).
            name: 'B1-root-imports-through-index',
            severity: 'error',
            comment:
                'docs/#1/spec.md B1: the application root imports modules only through index.ts',
            from: { path: '^src/[^/]+\\.ts$' },
            to: { path: UNIT, pathNot: UNIT_INDEX },
        },
        {
            // spec B2: domain/ does not reach NestJS, even transitively (T1-STRUCT-1): a domain file
            // importing a barrel that re-exports Nest code breaks it as much as a direct import.
            name: 'B2-domain-without-nestjs',
            severity: 'error',
            comment: 'docs/#1/spec.md B2: domain/ does not reach NestJS, even transitively',
            from: { path: '^src/(modules/[^/]+|common)/domain/' },
            to: { path: '(^|/)node_modules/(@nestjs/|nestjs-)', reachable: true },
        },
        {
            // spec B3: budgets and statements only read; they import no other domain module.
            name: 'B3-readers-import-no-domain-module',
            severity: 'error',
            comment:
                'docs/#1/spec.md B3: budgets and statements import no domain module; foreign data comes through their reader ports',
            from: { path: '^src/modules/(budgets|statements)/' },
            to: { path: '^src/modules/', pathNot: '^src/modules/$1/' },
        },
        {
            // spec B4: only transfers changes two accounts; no domain module imports it.
            name: 'B4-nobody-imports-transfers',
            severity: 'error',
            comment:
                'docs/#1/spec.md B4: no domain module, transactions included, imports transfers',
            from: { path: '^src/modules/', pathNot: '^src/modules/transfers/' },
            to: { path: '^src/modules/transfers/' },
        },
        {
            // spec B5: common imports no domain module.
            name: 'B5-common-independent',
            severity: 'error',
            comment: 'docs/#1/spec.md B5: common imports no domain module',
            from: { path: '^src/common/' },
            to: { path: '^src/modules/' },
        },
        {
            // spec B5: there are no import cycles.
            name: 'B5-no-circular',
            severity: 'error',
            comment: 'docs/#1/spec.md B5: there are no import cycles',
            from: {},
            to: { circular: true },
        },
        {
            // spec B7: the ORM and its generated client belong to the postgres adapters and storage.
            name: 'B7-orm-only-in-postgres-adapters',
            severity: 'error',
            comment:
                'docs/#2/spec.md B7: the ORM is imported only in adapters/postgres/ and storage/',
            from: { pathNot: '^src/(modules/[^/]+/adapters/postgres/|storage/)' },
            to: { path: '(^|/)node_modules/(@prisma/|prisma/)|^@prisma/' },
        },
        {
            // spec B8: adapters are wired by the module that owns them, and nowhere else.
            name: 'B8-adapters-imported-by-module-file',
            severity: 'error',
            comment: 'docs/#2/spec.md B8: adapters/ is imported only by <name>.module.ts',
            from: {
                path: '^src/',
                pathNot: '^src/modules/[^/]+/(adapters/|[^/]+\\.module\\.ts$)',
            },
            to: { path: '^src/modules/[^/]+/adapters/' },
        },
        {
            // spec B9: an adapter reaches foreign data through the shared storage, not another module.
            name: 'B9-adapters-import-no-other-module',
            severity: 'error',
            comment: 'docs/#2/spec.md B9: adapters/ import no other domain module',
            from: { path: '^src/modules/([^/]+)/adapters/' },
            to: { path: '^src/modules/', pathNot: '^src/modules/$1/' },
        },
        {
            // spec B9: storage is below the domain modules.
            name: 'B9-storage-imports-no-domain-module',
            severity: 'error',
            comment: 'docs/#2/spec.md B9: storage/ imports no domain module',
            from: { path: '^src/storage/' },
            to: { path: '^src/modules/' },
        },
        {
            // ADR 0015, T5-AC-6: the library gets everything from outside; it imports itself and
            // Node.js, so neither src/, Prisma, a database driver, NestJS nor an app module.
            name: 'L1-library-imports-only-itself',
            severity: 'error',
            comment:
                'docs/#5/spec.md T5-AC-6: packages/accounts imports only its own files and Node.js',
            from: { path: '^packages/accounts/src/' },
            to: { pathNot: '^packages/accounts/src/', dependencyTypesNot: ['core'] },
        },
        {
            // ADR 0015, T5-AC-6: the application knows only the public contract of the library.
            name: 'L2-library-only-through-its-entry',
            severity: 'error',
            comment:
                'docs/#5/spec.md T5-AC-6: src/ imports packages/accounts only through its entry',
            from: { path: '^src/' },
            to: {
                path: '^packages/',
                pathNot: '^packages/accounts/(src|dist)/index\\.(d\\.ts|ts|js)$',
            },
        },
        ...edgeRules,
    ],
    options: {
        doNotFollow: { path: 'node_modules' },
        // The generated Prisma client (not in git) is a tool's output, not code to review.
        exclude: { path: '^src/(storage/generated/|health/build-info\\.generated\\.ts)' },
        // Type-only imports count too: a boundary is about what a module knows, not what runs.
        tsPreCompilationDeps: true,
        tsConfig: { fileName: 'tsconfig.json' },
        // Resolves a package by its `exports`, as Node.js does: @fintrack/accounts has no `main`.
        enhancedResolveOptions: {
            exportsFields: ['exports'],
            conditionNames: ['types', 'import', 'default'],
        },
    },
};
