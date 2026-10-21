import type { Category } from '../domain/category.js';

/** Storage of categories; implemented by the storage layer in task #2. */
export interface CategoryRepository {
    findAll(): Promise<readonly Category[]>;
    findById(id: string): Promise<Category | null>;
    save(category: Category): Promise<void>;
}
