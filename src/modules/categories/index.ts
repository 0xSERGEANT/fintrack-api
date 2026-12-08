/** Public API of the categories module; other modules import only from here (rule B1). */
export { CategoriesModule } from './categories.module.js';
export { CategoriesService } from './categories.service.js';
/** @public A port: adapters implement it, and the module wires one of them. */
export type { CategoryRepository } from './ports/category.repository.js';
