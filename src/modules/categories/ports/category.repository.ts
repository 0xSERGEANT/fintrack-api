import type { Page, PageRequest } from '../../../common/domain/index.js';
import type { Category } from '../domain/category.js';

/** Injection token of the `CategoryRepository` adapter. */
export const CATEGORY_REPOSITORY = Symbol('CategoryRepository');

/**
 * Storage of categories, by user as accounts are. The memory adapter keeps them in the shared
 * in-memory database, the postgres adapter in the `categories` table.
 * @public A port: adapters implement it, and the module wires one of them.
 */
export interface CategoryRepository {
    /** One page of the user's categories, in ID order. */
    list(userId: string, page: PageRequest): Promise<Page<Category>>;
    findById(userId: string, id: string): Promise<Category | null>;
    add(category: Category): Promise<void>;
}
