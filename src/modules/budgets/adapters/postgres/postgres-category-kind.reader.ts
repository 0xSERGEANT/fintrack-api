import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../storage/index.js';
import type { CategoryKindReader } from '../../ports/category-kind.reader.js';

@Injectable()
export class PostgresCategoryKindReader implements CategoryKindReader {
    constructor(private readonly prisma: PrismaService) {}

    async kindOf(userId: string, categoryId: string): Promise<'income' | 'expense' | null> {
        const row = await this.prisma.db.category.findFirst({
            where: { id: categoryId, userId },
            select: { kind: true },
        });
        return row === null ? null : row.kind === 'income' ? 'income' : 'expense';
    }
}
