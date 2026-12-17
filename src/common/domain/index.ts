/**
 * The kernel of common without NestJS: what domain/ code may import (spec B1, B2). Money, errors,
 * pages and the transaction runner belong to `@fintrack/accounts` (ADR 0015) and are re-exported
 * here; src/common/index.ts re-exports it all next to the Nest infrastructure.
 */
export {
    ConflictError,
    InvalidInputError,
    MAX_MINOR,
    MIN_MINOR,
    Money,
    type MoneyJson,
    NotFoundError,
    type Page,
    type PageQuery,
    type PageRequest,
    pageRequestOf,
    toPage,
    TransactionRunner,
    UnauthenticatedError,
    UnavailableError,
    UnprocessableError,
} from '@fintrack/accounts';
export {
    type IdempotencyRecord,
    IdempotencyStore,
    replayOrRun,
    type Reply,
    requestHash,
} from './idempotency.js';
export { type Patience, Turns } from './turns.js';
