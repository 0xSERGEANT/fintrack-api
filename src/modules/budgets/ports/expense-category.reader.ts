/**
 * Whether a category exists and is an expense category, read from categories. A reader port
 * (rule B3), so budgets does not import categories.
 */
export interface ExpenseCategoryReader {
    isExpenseCategory(categoryId: string): Promise<boolean>;
}
