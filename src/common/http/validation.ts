import type { ArgumentMetadata, Provider } from '@nestjs/common';
import { APP_PIPE } from '@nestjs/core';
import { createZodValidationPipe } from 'nestjs-zod';

class StrictZodValidationPipe extends createZodValidationPipe({ strictSchemaDeclaration: true }) {
    override transform(value: unknown, metadata: ArgumentMetadata): unknown {
        // A custom decorator such as @CurrentUserId() reads trusted request data and checks it
        // itself; only body, query and path parameters have a client-chosen shape to validate.
        return metadata.type === 'custom' ? value : super.transform(value, metadata);
    }
}

/**
 * Validates every body, query and path parameter against its Zod DTO (ADR 0008). Strict: a
 * parameter without a DTO is a server error, so a missing validation cannot pass unnoticed.
 */
export const ZOD_VALIDATION_PIPE: Provider = {
    provide: APP_PIPE,
    useClass: StrictZodValidationPipe,
};
