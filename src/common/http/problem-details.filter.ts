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
import { DomainError, type DomainErrorKind } from '../domain/errors.js';

/** RFC 9457 problem details. */
export interface ProblemDetails {
    readonly type: string;
    readonly title: string;
    readonly status: number;
    readonly detail: string;
    readonly instance: string;
}

const STATUS_BY_KIND: Record<DomainErrorKind, HttpStatus> = {
    invalid: HttpStatus.UNPROCESSABLE_ENTITY,
    not_found: HttpStatus.NOT_FOUND,
    conflict: HttpStatus.CONFLICT,
};

/**
 * Answers every error as `application/problem+json`: domain errors by their kind, HTTP exceptions
 * by their status, anything else as 500 without internal details.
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
        void http
            .getResponse<FastifyReply>()
            .status(problem.status)
            .header('content-type', 'application/problem+json; charset=utf-8')
            .send({ ...problem, detail });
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
        if (exception instanceof HttpException) {
            const status = exception.getStatus();
            return {
                type: 'about:blank',
                title: titleOf(status),
                status,
                detail: exception.message,
                instance,
            };
        }
        this.logger.error(exception);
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
