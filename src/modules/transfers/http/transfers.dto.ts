import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import {
    dateTimeSchema,
    idSchema,
    pageQuerySchema,
    positiveMinorUnitsSchema,
} from '../../../common/index.js';

export class CreateTransferDto extends createZodDto(
    z.object({
        fromAccountId: idSchema,
        toAccountId: idSchema,
        amountMinor: positiveMinorUnitsSchema,
        occurredAt: dateTimeSchema,
    }),
) {}

export class ListTransfersQueryDto extends createZodDto(pageQuerySchema) {}
