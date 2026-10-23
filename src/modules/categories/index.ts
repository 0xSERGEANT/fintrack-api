/** Public API of the categories module; other modules import only from here (rule B1). */
export { CategoriesModule } from './categories.module.js';
export { CategoriesService } from './categories.service.js';
/** @public A port: an adapter implements it in task #2, so nothing imports it yet. */
export type { CategoryRepository } from './ports/category.repository.js';
