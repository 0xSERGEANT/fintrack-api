import { AsyncLocalStorage } from 'node:async_hooks';
import {
    type CallHandler,
    type ExecutionContext,
    Injectable,
    type NestInterceptor,
} from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import { Observable, tap } from 'rxjs';

/** The response header that carries the count, outside production only (docs/#2/spec.md, T2-AC-3). */
export const SQL_COUNT_HEADER = 'x-sql-count';

/** A statement as the client sent it: the text with its $1 placeholders, and the arguments. */
export interface Statement {
    readonly sql: string;
    readonly params: unknown[];
}

/** Statements that only frame a transaction: the spec counts the SQL of the use case, not these. */
const FRAMING = /^\s*(begin|commit|rollback|savepoint|release|set\s+transaction)\b/i;

/**
 * Counts the SQL statements the database receives for one HTTP request, so a test can tell that a
 * list costs the same for 1 and for 50 rows (no N+1). The count belongs to the request through an
 * AsyncLocalStorage, so parallel requests do not mix. It is switched on outside production only.
 */
@Injectable()
export class SqlCounter {
    private readonly requests = new AsyncLocalStorage<{ statements: number }>();

    private readonly watchers = new Set<(statement: Statement) => void>();

    /** Tells every statement the client sends, with its arguments, until the returned stop is called. */
    watch(watcher: (statement: Statement) => void): () => void {
        this.watchers.add(watcher);
        return () => {
            this.watchers.delete(watcher);
        };
    }

    /** Called for every statement the client sends; counts it for the request that caused it. */
    record(sql: string, params = '[]'): void {
        for (const watcher of this.watchers) {
            watcher({ sql, params: JSON.parse(params) as unknown[] });
        }
        const request = this.requests.getStore();
        if (request !== undefined && !FRAMING.test(sql)) {
            request.statements += 1;
        }
    }

    /** Runs `work` with a count of its own and tells the count when `work` has finished. */
    measure<T>(work: () => Observable<T>, onDone: (statements: number) => void): Observable<T> {
        return new Observable<T>((subscriber) => {
            const request = { statements: 0 };
            // The handler runs on subscription, so the subscription has to happen inside `run`.
            this.requests.run(request, () => {
                work()
                    .pipe(
                        tap(() => {
                            onDone(request.statements);
                        }),
                    )
                    .subscribe(subscriber);
            });
        });
    }
}

/** Puts the count of the request in `X-Sql-Count`; registered only outside production. */
@Injectable()
export class SqlCountInterceptor implements NestInterceptor {
    constructor(private readonly counter: SqlCounter) {}

    intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
        const reply = context.switchToHttp().getResponse<FastifyReply>();
        return this.counter.measure(
            () => next.handle(),
            (statements) => {
                reply.header(SQL_COUNT_HEADER, String(statements));
            },
        );
    }
}
