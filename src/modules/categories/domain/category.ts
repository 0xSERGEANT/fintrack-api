/** A transaction takes its kind from its category: income or expense. */
export type CategoryKind = 'income' | 'expense';

export interface Category {
    readonly id: string;
    readonly name: string;
    readonly kind: CategoryKind;
}
