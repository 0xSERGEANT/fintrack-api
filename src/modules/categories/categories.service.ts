import { Inject, Injectable } from '@nestjs/common';
import { type Page, type PageQuery, pageRequestOf, TransactionRunner } from '../../common/index.js';
import {
    type CategoryKind,
    type CategoryView,
    newCategory,
    toCategoryView,
} from './domain/category.js';
import { CATEGORY_REPOSITORY, type CategoryRepository } from './ports/category.repository.js';

/**
 * Use cases of the categories module (S5). transactions depends on it to check a category and
 * take its kind.
 */
@Injectable()
export class CategoriesService {
    constructor(
        @Inject(CATEGORY_REPOSITORY) private readonly categories: CategoryRepository,
        private readonly runner: TransactionRunner,
    ) {}

    /** S5: the user's categories, a page at a time. */
    async list(userId: string, query: PageQuery): Promise<Page<CategoryView>> {
        const page = await this.categories.list(userId, pageRequestOf(query, 1));
        return { items: page.items.map(toCategoryView), nextCursor: page.nextCursor };
    }

    create(userId: string, input: { name: string; kind: CategoryKind }): Promise<CategoryView> {
        return this.runner.run(async () => {
            const category = newCategory(userId, input.name, input.kind);
            await this.categories.add(category);
            return toCategoryView(category);
        });
    }
}
