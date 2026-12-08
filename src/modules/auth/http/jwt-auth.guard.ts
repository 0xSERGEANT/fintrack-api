import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { FastifyRequest } from 'fastify';
import { IS_PUBLIC, UnauthenticatedError } from '../../../common/index.js';
import { AuthService } from '../auth.service.js';

const BEARER = /^Bearer (\S+)$/;

/**
 * The global guard: every route needs a valid access token except those marked `@Public()`. The
 * user of the token is left on the request for `@CurrentUserId()`.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
    constructor(
        private readonly reflector: Reflector,
        private readonly auth: AuthService,
    ) {}

    async canActivate(context: ExecutionContext): Promise<boolean> {
        const isPublic = this.reflector.getAllAndOverride<boolean | undefined>(IS_PUBLIC, [
            context.getHandler(),
            context.getClass(),
        ]);
        if (isPublic === true) {
            return true;
        }
        const request = context.switchToHttp().getRequest<FastifyRequest>();
        const token = BEARER.exec(request.headers.authorization ?? '')?.[1];
        const userId = token === undefined ? null : await this.auth.verify(token);
        if (userId === null) {
            throw new UnauthenticatedError('invalid_token', 'A valid access token is required');
        }
        request.userId = userId;
        return true;
    }
}
