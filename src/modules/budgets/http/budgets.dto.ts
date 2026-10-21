import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import { idSchema, monthSchema, positiveMinorUnitsSchema } from '../../../common/index.js';

export class SetBudgetDto extends createZodDto(
    z.object({
        categoryId: idSchema,
        month: monthSchema,
        limitMinor: positiveMinorUnitsSchema,
    }),
) {}

export class MonthParamsDto extends createZodDto(z.object({ month: monthSchema })) {}
