import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../storage/index.js';
import type { StatementAccountReader } from '../../ports/account.reader.js';

@Injectable()
export class PostgresStatementAccountReader implements StatementAccountReader {
    constructor(private readonly prisma: PrismaService) {}

    findAccount(
        userId: string,
        accountId: string,
    ): Promise<{ readonly id: string; readonly currency: string } | null> {
        return this.prisma.db.account.findFirst({
            where: { id: accountId, userId },
            select: { id: true, currency: true },
        });
    }
}
