/**
 * The kernel of common without NestJS: what domain/ code may import (spec B1, B2). Everything here
 * is plain TypeScript; src/common/index.ts re-exports it next to the Nest infrastructure.
 */
export {
    ConflictError,
    InvalidInputError,
    NotFoundError,
    UnauthenticatedError,
    UnavailableError,
    UnprocessableError,
} from './errors.js';
export {
    type IdempotencyRecord,
    IdempotencyStore,
    replayOrRun,
    type Reply,
    requestHash,
} from './idempotency.js';
export { MAX_MINOR, MIN_MINOR, Money, type MoneyJson } from './money.js';
export {
    type Page,
    type PageQuery,
    type PageRequest,
    pageRequestOf,
    toPage,
} from './pagination.js';
export { TransactionRunner } from './transaction-runner.js';
