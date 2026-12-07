/** Injection token of the `CategoryKindReader` adapter. */
export const CATEGORY_KIND_READER = Symbol('CategoryKindReader');

/**
 * The kind of a category of the user, read from categories: null when there is no such category.
 * A reader port (rule B3), so budgets does not import categories.
 * @public A port: adapters implement it, and the module wires one of them.
 */
export interface CategoryKindReader {
    kindOf(userId: string, categoryId: string): Promise<'income' | 'expense' | null>;
}
