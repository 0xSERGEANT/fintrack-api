import { Controller, Get, Module, NotImplementedException } from '@nestjs/common';
import { APP_FILTER, NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
    ConflictError,
    InvalidInputError,
    NotFoundError,
    type ProblemDetails,
    ProblemDetailsFilter,
} from '../../src/common/index.js';

@Controller('probe')
class ProbeController {
    @Get('invalid')
    invalid(): never {
        throw new InvalidInputError('currency_mismatch', 'Cannot combine UAH with USD');
    }

    @Get('not-found')
    notFound(): never {
        throw new NotFoundError('account_not_found', 'Account does not exist');
    }

    @Get('conflict')
    conflict(): never {
        throw new ConflictError('account_not_empty', 'Account balance is not zero');
    }

    @Get('http')
    http(): never {
        throw new NotImplementedException();
    }

    @Get('crash')
    crash(): never {
        throw new Error('internal detail that must not leak');
    }
}

@Module({
    controllers: [ProbeController],
    providers: [{ provide: APP_FILTER, useClass: ProblemDetailsFilter }],
})
class ProbeModule {}

let app: NestFastifyApplication;

beforeAll(async () => {
    app = await NestFactory.create<NestFastifyApplication>(ProbeModule, new FastifyAdapter(), {
        logger: false,
    });
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
});

afterAll(async () => {
    await app.close();
});

async function problemOf(
    url: string,
): Promise<{ status: number; type: string; body: ProblemDetails }> {
    const response = await app.inject({ method: 'GET', url });
    return {
        status: response.statusCode,
        type: String(response.headers['content-type']),
        body: response.json<ProblemDetails>(),
    };
}

describe('errors: every error is answered as problem+json', () => {
    it.each([
        ['/probe/invalid', 422, 'urn:fintrack:problem:currency_mismatch'],
        ['/probe/not-found', 404, 'urn:fintrack:problem:account_not_found'],
        ['/probe/conflict', 409, 'urn:fintrack:problem:account_not_empty'],
    ])('maps the domain error behind %s to %i with its code', async (url, status, type) => {
        const problem = await problemOf(url);

        expect(problem.status).toBe(status);
        expect(problem.type).toMatch(/^application\/problem\+json/);
        expect(problem.body).toMatchObject({ type, status, instance: url });
    });

    it('keeps the status of an HTTP exception', async () => {
        const problem = await problemOf('/probe/http');

        expect(problem.body).toMatchObject({
            type: 'about:blank',
            title: 'Not Implemented',
            status: 501,
        });
    });

    it('answers any other error with 500 and no internal detail', async () => {
        const problem = await problemOf('/probe/crash');

        expect(problem.status).toBe(500);
        expect(JSON.stringify(problem.body)).not.toContain('internal detail');
    });

    it('does not echo the query string back', async () => {
        const problem = await problemOf('/probe/conflict?token=SECRET');

        expect(problem.body.instance).toBe('/probe/conflict');
        expect(JSON.stringify(problem.body)).not.toContain('SECRET');
    });
});
