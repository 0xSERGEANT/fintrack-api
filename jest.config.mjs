/** @type {import('jest').Config} */
export default {
    testEnvironment: 'node',
    roots: ['<rootDir>/tests'],
    testMatch: ['**/*.spec.ts'],
    transform: {
        '^.+\\.ts$': [
            '@swc/jest',
            {
                jsc: {
                    target: 'es2023',
                    parser: { syntax: 'typescript', decorators: true },
                    // NestJS dependency injection relies on emitted decorator metadata.
                    transform: { legacyDecorator: true, decoratorMetadata: true },
                },
                module: { type: 'commonjs' },
                sourceMaps: 'inline',
            },
        ],
    },
};
