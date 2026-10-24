/**
 * Whether a category exists and is an expense category, read from categories. A reader port
 * (rule B3), so budgets does not import categories.
 * @public A port: an adapter implements it in task #2, so nothing imports it yet.
 */
export interface ExpenseCategoryReader {
    isExpenseCategory(categoryId: string): Promise<boolean>;
}
