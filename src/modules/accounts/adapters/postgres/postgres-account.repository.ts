import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../storage/index.js';
import type { Account } from '../../domain/account.js';
import type { AccountRepository } from '../../ports/account.repository.js';

@Injectable()
export class PostgresAccountRepository implements AccountRepository {
    constructor(private readonly prisma: PrismaService) {}

    async findById(userId: string, id: string): Promise<Account | null> {
        const row = await this.prisma.db.account.findFirst({ where: { id, userId } });
        return row === null ? null : { ...row };
    }

    async add(account: Account): Promise<void> {
        await this.prisma.db.account.create({ data: { ...account } });
    }

    async markArchived(userId: string, id: string, at: Date): Promise<void> {
        await this.prisma.db.account.updateMany({
            where: { id, userId },
            data: { archivedAt: at },
        });
    }
}
