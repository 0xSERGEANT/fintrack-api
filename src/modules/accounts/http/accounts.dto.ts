import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import { currencySchema, idParamsSchema, pageQuerySchema } from '../../../common/index.js';

export class CreateAccountDto extends createZodDto(
    z.object({
        name: z.string().trim().min(1).max(100),
        currency: currencySchema,
    }),
) {}

export class AccountIdParamsDto extends createZodDto(idParamsSchema) {}

export class ListAccountsQueryDto extends createZodDto(pageQuerySchema) {}
