import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { InvalidInputError, type Reply } from '../domain/index.js';

/** Printable ASCII, 1-255 characters: room for a UUID, and nothing a log line could not hold. */
const KEY_FORMAT = /^[\x21-\x7e]{1,255}$/;

/** The `Idempotency-Key` header of a POST: optional; when present it must have the format. */
export const IdempotencyKey = createParamDecorator(
    (_data: unknown, context: ExecutionContext): string | undefined => {
        const raw = context.switchToHttp().getRequest<FastifyRequest>().headers['idempotency-key'];
        if (raw === undefined) {
            return undefined;
        }
        if (typeof raw !== 'string' || !KEY_FORMAT.test(raw)) {
            throw new InvalidInputError(
                'invalid_idempotency_key',
                'Idempotency-Key must be 1-255 printable ASCII characters',
            );
        }
        return raw;
    },
);

/** Sends the status of a stored or fresh reply and returns its body for Nest to serialize. */
export function respond<T>(reply: FastifyReply, { statusCode, body }: Reply<T>): T {
    void reply.code(statusCode);
    return body;
}
