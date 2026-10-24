import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import { dateTimeSchema, idSchema } from '../../../common/index.js';

/** The period is `[from, to)`: `from` included, `to` excluded. */
export class StatementQueryDto extends createZodDto(
    z.object({
        accountId: idSchema,
        from: dateTimeSchema,
        to: dateTimeSchema,
    }),
) {}
