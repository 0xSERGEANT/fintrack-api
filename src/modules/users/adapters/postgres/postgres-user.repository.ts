import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../storage/index.js';
import type { User } from '../../domain/user.js';
import type { UserRepository } from '../../ports/user.repository.js';

@Injectable()
export class PostgresUserRepository implements UserRepository {
    constructor(private readonly prisma: PrismaService) {}

    async findById(id: string): Promise<User | null> {
        const row = await this.prisma.db.user.findUnique({ where: { id } });
        return row === null ? null : toUser(row);
    }

    async findByEmail(email: string): Promise<User | null> {
        const row = await this.prisma.db.user.findUnique({ where: { email } });
        return row === null ? null : toUser(row);
    }

    async save(user: User): Promise<void> {
        const { id, email, passwordHash } = user;
        await this.prisma.db.user.upsert({
            where: { id },
            create: { id, email, passwordHash },
            update: { email, passwordHash },
        });
    }
}

function toUser(row: { id: string; email: string; passwordHash: string }): User {
    return { id: row.id, email: row.email, passwordHash: row.passwordHash };
}
