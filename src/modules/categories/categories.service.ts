import { Inject, Injectable } from '@nestjs/common';
import {
    NotFoundError,
    type Page,
    type PageQuery,
    pageRequestOf,
    TransactionRunner,
} from '../../common/index.js';
import {
    type Category,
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
        const page = await this.categories.list(userId, pageRequestOf(query, ['id']));
        return { items: page.items.map(toCategoryView), nextCursor: page.nextCursor };
    }

    create(userId: string, input: { name: string; kind: CategoryKind }): Promise<CategoryView> {
        return this.runner.run(async () => {
            const category = newCategory(userId, input.name, input.kind);
            await this.categories.add(category);
            return toCategoryView(category);
        });
    }

    /** For transactions: the user's category, which must exist (404). */
    async require(userId: string, id: string): Promise<Category> {
        const category = await this.categories.findById(userId, id);
        if (category === null) {
            throw new NotFoundError('category_not_found', `Category ${id} does not exist`);
        }
        return category;
    }
}
