import { defineConfig } from 'vitest/config';

// NestJS dependency injection needs emitted decorator metadata. Vite's built-in TypeScript
// transformer (oxc) takes experimentalDecorators and emitDecoratorMetadata from tsconfig.json,
// so tests and the tsc build share one set of compiler settings.
export default defineConfig({
    test: {
        include: ['tests/**/*.spec.ts'],
        // The persistent transform cache is not invalidated when tsconfig.json changes, so a
        // compiler-option change could be tested against stale output.
        fsModuleCache: false,
    },
});
