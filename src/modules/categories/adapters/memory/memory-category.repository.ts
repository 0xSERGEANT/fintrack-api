import { Injectable } from '@nestjs/common';
import type { Page, PageRequest } from '../../../../common/index.js';
import { MemoryDatabase, pageById } from '../../../../storage/index.js';
import type { Category } from '../../domain/category.js';
import type { CategoryRepository } from '../../ports/category.repository.js';

@Injectable()
export class MemoryCategoryRepository implements CategoryRepository {
    constructor(private readonly db: MemoryDatabase) {}

    list(userId: string, page: PageRequest): Promise<Page<Category>> {
        const owned = [...this.db.categories.values()].filter((row) => row.userId === userId);
        return Promise.resolve(pageById(owned, page));
    }

    findById(userId: string, id: string): Promise<Category | null> {
        const category = this.db.categories.get(id);
        return Promise.resolve(category?.userId === userId ? category : null);
    }

    add(category: Category): Promise<void> {
        this.db.categories.set(category.id, category);
        return Promise.resolve();
    }
}
