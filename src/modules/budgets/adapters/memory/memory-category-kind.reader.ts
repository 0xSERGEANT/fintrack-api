import { Injectable } from '@nestjs/common';
import { MemoryDatabase } from '../../../../storage/index.js';
import type { CategoryKindReader } from '../../ports/category-kind.reader.js';

@Injectable()
export class MemoryCategoryKindReader implements CategoryKindReader {
    constructor(private readonly db: MemoryDatabase) {}

    kindOf(userId: string, categoryId: string): Promise<'income' | 'expense' | null> {
        const category = this.db.categories.get(categoryId);
        return Promise.resolve(category?.userId === userId ? category.kind : null);
    }
}
