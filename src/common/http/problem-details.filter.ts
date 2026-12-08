import { STATUS_CODES } from 'node:http';
import {
    type ArgumentsHost,
    Catch,
    type ExceptionFilter,
    HttpException,
    HttpStatus,
    Logger,
} from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { ZodValidationException } from 'nestjs-zod';
import { ZodError } from 'zod';
import { DomainError, type DomainErrorKind, UnavailableError } from '../domain/errors.js';

/** RFC 9457 problem details. */
export interface ProblemDetails {
    readonly type: string;
    readonly title: string;
    readonly status: number;
    readonly detail: string;
    readonly instance: string;
    /** Extension member: one entry per invalid field of a request that failed validation. */
    readonly errors?: readonly { readonly path: string; readonly message: string }[];
}

const STATUS_BY_KIND: Record<DomainErrorKind, HttpStatus> = {
    invalid: HttpStatus.BAD_REQUEST,
    unauthenticated: HttpStatus.UNAUTHORIZED,
    not_found: HttpStatus.NOT_FOUND,
    conflict: HttpStatus.CONFLICT,
    unprocessable: HttpStatus.UNPROCESSABLE_ENTITY,
    unavailable: HttpStatus.SERVICE_UNAVAILABLE,
};

/**
 * Answers every error as `application/problem+json`: domain errors by their kind, HTTP exceptions
 * by their status (503 with `Retry-After`), validation errors with the invalid fields, anything else (500 included) as
 * 500 without internal details.
 */
@Catch()
export class ProblemDetailsFilter implements ExceptionFilter {
    private readonly logger = new Logger(ProblemDetailsFilter.name);

    catch(exception: unknown, host: ArgumentsHost): void {
        const http = host.switchToHttp();
        const request = http.getRequest<FastifyRequest>();
        // The path only: a query string may carry values that must not be echoed back.
        const instance = new URL(request.url, 'http://localhost').pathname;
        const problem = this.toProblem(exception, instance);
        // Nest's own messages, such as "Cannot GET /path?query", repeat the full URL.
        const detail = problem.detail.replaceAll(request.url, instance);
        const reply = http
            .getResponse<FastifyReply>()
            .status(problem.status)
            .header('content-type', 'application/problem+json; charset=utf-8');
        if (exception instanceof UnavailableError) {
            reply.header('retry-after', String(exception.retryAfterSeconds));
        }
        void reply.send({ ...problem, detail });
    }

    private toProblem(exception: unknown, instance: string): ProblemDetails {
        if (exception instanceof DomainError) {
            const status = STATUS_BY_KIND[exception.kind];
            return {
                type: `urn:fintrack:problem:${exception.code}`,
                title: titleOf(status),
                status,
                detail: exception.message,
                instance,
            };
        }
        if (exception instanceof ZodValidationException) {
            const status = HttpStatus.BAD_REQUEST;
            const error = exception.getZodError();
            return {
                type: 'urn:fintrack:problem:validation_failed',
                title: titleOf(status),
                status,
                detail: 'The request does not match its schema',
                instance,
                errors:
                    error instanceof ZodError
                        ? error.issues.map((issue) => ({
                              path: issue.path.map(String).join('.'),
                              message: issue.message,
                          }))
                        : [],
            };
        }
        if (exception instanceof HttpException && exception.getStatus() !== 500) {
            const status = exception.getStatus();
            return {
                type: 'about:blank',
                title: titleOf(status),
                status,
                detail: exception.message,
                instance,
            };
        }
        // The name and message only: a stack, or the message of a driver, may quote SQL or arguments.
        this.logger.error(
            exception instanceof Error
                ? `${exception.name}: ${exception.message}`
                : 'Unknown error',
        );
        if (exception instanceof Error && exception.stack !== undefined) {
            this.logger.debug(exception.stack);
        }
        const status = HttpStatus.INTERNAL_SERVER_ERROR;
        return {
            type: 'about:blank',
            title: titleOf(status),
            status,
            detail: 'The server could not complete the request',
            instance,
        };
    }
}

function titleOf(status: number): string {
    return STATUS_CODES[status] ?? 'Error';
}
