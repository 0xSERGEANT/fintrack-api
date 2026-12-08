import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import {
    currencySchema,
    idSchema,
    monthSchema,
    pageQuerySchema,
    positiveMinorUnitsSchema,
} from '../../../common/index.js';

export class SetBudgetDto extends createZodDto(
    z.object({
        categoryId: idSchema,
        month: monthSchema,
        limitMinor: positiveMinorUnitsSchema,
        /** Only expenses on accounts of this currency count against the limit. */
        currency: currencySchema,
    }),
) {}

export class MonthParamsDto extends createZodDto(z.object({ month: monthSchema })) {}

export class BudgetUsageQueryDto extends createZodDto(pageQuerySchema) {}
