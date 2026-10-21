import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

export class CreateCategoryDto extends createZodDto(
    z.object({
        name: z.string().trim().min(1).max(100),
        kind: z.enum(['income', 'expense']),
    }),
) {}
