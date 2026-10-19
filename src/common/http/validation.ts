import type { Provider } from '@nestjs/common';
import { APP_PIPE } from '@nestjs/core';
import { createZodValidationPipe } from 'nestjs-zod';

/**
 * Validates every body, query and path parameter against its Zod DTO (ADR 0008). Strict: a
 * parameter without a DTO is a server error, so a missing validation cannot pass unnoticed.
 */
export const ZOD_VALIDATION_PIPE: Provider = {
    provide: APP_PIPE,
    useClass: createZodValidationPipe({ strictSchemaDeclaration: true }),
};
