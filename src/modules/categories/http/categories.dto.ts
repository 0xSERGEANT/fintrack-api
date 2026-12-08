import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import { pageQuerySchema } from '../../../common/index.js';

export class CreateCategoryDto extends createZodDto(
    z.object({
        name: z.string().trim().min(1).max(100),
        kind: z.enum(['income', 'expense']),
    }),
) {}

export class ListCategoriesQueryDto extends createZodDto(pageQuerySchema) {}
