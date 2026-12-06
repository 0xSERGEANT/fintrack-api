import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import {
    dateTimeSchema,
    idSchema,
    pageQuerySchema,
    positiveMinorUnitsSchema,
} from '../../../common/index.js';

export class RecordTransactionDto extends createZodDto(
    z.object({
        accountId: idSchema,
        categoryId: idSchema,
        amountMinor: positiveMinorUnitsSchema,
        occurredAt: dateTimeSchema,
        note: z.string().trim().max(500).optional(),
    }),
) {}

export class ListTransactionsQueryDto extends createZodDto(
    pageQuerySchema.extend({
        accountId: idSchema.optional(),
    }),
) {}
