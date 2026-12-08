import { Injectable } from '@nestjs/common';
import { ConflictError, type IdempotencyRecord, IdempotencyStore } from '../common/index.js';
import { Prisma } from './generated/client.js';
import { PrismaService } from './prisma.service.js';

/** The keys in the `idempotency_keys` table; its primary key is what stops a duplicate. */
@Injectable()
export class PostgresIdempotencyStore extends IdempotencyStore {
    constructor(private readonly prisma: PrismaService) {
        super();
    }

    async find(key: string): Promise<IdempotencyRecord | null> {
        const row = await this.prisma.db.idempotencyKey.findUnique({ where: { key } });
        return row === null
            ? null
            : {
                  key: row.key,
                  requestHash: row.requestHash,
                  statusCode: row.statusCode,
                  response: row.response,
              };
    }

    async save(record: IdempotencyRecord): Promise<void> {
        try {
            await this.prisma.db.idempotencyKey.create({
                data: {
                    key: record.key,
                    requestHash: record.requestHash,
                    statusCode: record.statusCode,
                    response: record.response as Prisma.InputJsonValue,
                },
            });
        } catch (error) {
            if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
                throw new ConflictError('idempotency_key_in_use', 'The Idempotency-Key is in use');
            }
            throw error;
        }
    }
}
