import { Injectable } from '@nestjs/common';
import { type Page, type PageRequest, toPage } from '../../../../common/index.js';
import { PrismaService } from '../../../../storage/index.js';
import type { Category } from '../../domain/category.js';
import type { CategoryRepository } from '../../ports/category.repository.js';

interface CategoryRow {
    id: string;
    userId: string;
    name: string;
    kind: string;
}

/** The CHECK constraint of the table lets only 'income' and 'expense' in. */
function toCategory(row: CategoryRow): Category {
    return {
        id: row.id,
        userId: row.userId,
        name: row.name,
        kind: row.kind === 'income' ? 'income' : 'expense',
    };
}

@Injectable()
export class PostgresCategoryRepository implements CategoryRepository {
    constructor(private readonly prisma: PrismaService) {}

    async list(userId: string, page: PageRequest): Promise<Page<Category>> {
        const rows = await this.prisma.db.category.findMany({
            where: { userId, ...(page.after === null ? {} : { id: { gt: page.after[0] ?? '' } }) },
            orderBy: { id: 'asc' },
            take: page.limit + 1,
        });
        return toPage(rows.map(toCategory), page.limit, (category) => [category.id]);
    }

    async findById(userId: string, id: string): Promise<Category | null> {
        const row = await this.prisma.db.category.findFirst({ where: { id, userId } });
        return row === null ? null : toCategory(row);
    }

    async add(category: Category): Promise<void> {
        await this.prisma.db.category.create({ data: { ...category } });
    }
}
