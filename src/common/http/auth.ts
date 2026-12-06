import { createParamDecorator, type ExecutionContext, SetMetadata } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { UnauthenticatedError } from '../domain/index.js';

declare module 'fastify' {
    interface FastifyRequest {
        /** The user of a valid access token; set by the JWT guard of the auth module. */
        userId?: string;
    }
}

/** Metadata key of `@Public()`, read by the JWT guard. */
export const IS_PUBLIC = 'fintrack:public';

/** Opts a route out of the global JWT guard: login, health probes, the version. */
export const Public = (): MethodDecorator & ClassDecorator => SetMetadata(IS_PUBLIC, true);

/** The ID of the signed-in user, taken from the access token. */
export const CurrentUserId = createParamDecorator((_data: unknown, context: ExecutionContext) => {
    const userId = context.switchToHttp().getRequest<FastifyRequest>().userId;
    if (userId === undefined) {
        throw new UnauthenticatedError('invalid_token', 'A valid access token is required');
    }
    return userId;
});
