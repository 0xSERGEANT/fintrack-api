import { Logger } from '@nestjs/common';
import { storageErrorCode } from './postgres-errors.js';

/**
 * Nest's logger, so every line goes through nestjs-pino, which adds the `businessProcessId` of the
 * request that caused the operation (ADR 0015).
 */
const logger = new Logger('Database');

/** The words for the two outcomes of an operation. */
interface Outcomes {
    readonly ok: string;
    readonly failed: string;
}

const QUERY: Outcomes = { ok: 'ok', failed: 'failed' };
export const TRANSACTION: Outcomes = { ok: 'committed', failed: 'rolled back' };

/** The rows that Prisma returned, or changed when it only counts them. */
function rowsOf(result: unknown): number {
    if (Array.isArray(result)) {
        return result.length;
    }
    if (typeof result !== 'object' || result === null) {
        return 0;
    }
    return 'count' in result && typeof result.count === 'number' ? result.count : 1;
}

/**
 * `Account.findFirst`, or `$queryRaw transactions` with the first table of a raw statement. Never
 * the SQL or its arguments: the log holds neither (docs/#2/spec.md).
 */
export function operationName(model: string | undefined, operation: string, args: unknown): string {
    if (model !== undefined) {
        return `${model}.${operation}`;
    }
    const sql =
        typeof args === 'object' && args !== null && 'sql' in args && typeof args.sql === 'string'
            ? args.sql
            : '';
    const table = /\bfrom\s+"?([a-z_]+)/i.exec(sql)?.[1];
    return table === undefined ? operation : `${operation} ${table}`;
}

/** Runs one operation of the database and logs its outcome: rows, or the code of the failure. */
export async function logged<T>(
    operation: string,
    run: () => Promise<T>,
    outcomes = QUERY,
): Promise<T> {
    const started = performance.now();
    const durationMs = (): number => Math.round(performance.now() - started);
    try {
        const result = await run();
        logger.log({
            msg: `${operation}: ${outcomes.ok}`,
            operation,
            outcome: outcomes.ok,
            ...(outcomes === QUERY && { rows: rowsOf(result) }),
            durationMs: durationMs(),
        });
        return result;
    } catch (error) {
        const code = storageErrorCode(error);
        logger.warn({
            msg: `${operation}: ${outcomes.failed} (${code})`,
            operation,
            outcome: outcomes.failed,
            code,
            durationMs: durationMs(),
        });
        throw error;
    }
}
