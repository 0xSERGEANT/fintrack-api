import { randomUUID } from 'node:crypto';

/** A transaction takes its kind from its category: income or expense. */
export type CategoryKind = 'income' | 'expense';

export interface Category {
    readonly id: string;
    readonly userId: string;
    readonly name: string;
    readonly kind: CategoryKind;
}

/** What the API shows of a category. */
export interface CategoryView {
    readonly id: string;
    readonly name: string;
    readonly kind: CategoryKind;
}

export function newCategory(userId: string, name: string, kind: CategoryKind): Category {
    return { id: randomUUID(), userId, name, kind };
}

export function toCategoryView({ id, name, kind }: Category): CategoryView {
    return { id, name, kind };
}
