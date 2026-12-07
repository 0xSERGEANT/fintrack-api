/**
 * Errors raised by domain rules. They name what went wrong, not how to answer it: the HTTP layer
 * maps each kind to a status code, so domain code stays free of HTTP.
 */
export type DomainErrorKind =
    'invalid' | 'unauthenticated' | 'not_found' | 'conflict' | 'unprocessable' | 'unavailable';

export abstract class DomainError extends Error {
    abstract readonly kind: DomainErrorKind;

    /** Stable machine-readable code, for example `currency_mismatch`. */
    abstract readonly code: string;
}

/** A value breaks a domain rule, for example a negative amount. */
export class InvalidInputError extends DomainError {
    override readonly name = 'InvalidInputError';
    readonly kind = 'invalid';

    constructor(
        readonly code: string,
        message: string,
    ) {
        super(message);
    }
}

/** A referenced entity does not exist. */
export class NotFoundError extends DomainError {
    override readonly name = 'NotFoundError';
    readonly kind = 'not_found';

    constructor(
        readonly code: string,
        message: string,
    ) {
        super(message);
    }
}

/** The request conflicts with the current state, for example archiving a non-empty account. */
export class ConflictError extends DomainError {
    override readonly name = 'ConflictError';
    readonly kind = 'conflict';

    constructor(
        readonly code: string,
        message: string,
    ) {
        super(message);
    }
}

/** The caller is not signed in: a bad token, or wrong credentials (never says which half). */
export class UnauthenticatedError extends DomainError {
    override readonly name = 'UnauthenticatedError';
    readonly kind = 'unauthenticated';

    constructor(
        readonly code: string,
        message: string,
    ) {
        super(message);
    }
}

/** The request is well formed but cannot be processed, for example an Idempotency-Key reused with another body. */
export class UnprocessableError extends DomainError {
    override readonly name = 'UnprocessableError';
    readonly kind = 'unprocessable';

    constructor(
        readonly code: string,
        message: string,
    ) {
        super(message);
    }
}

/**
 * The data source cannot serve the request now, and the same request may succeed later: the
 * database is down, or the change kept conflicting with others (docs/#2/spec.md, 503).
 */
export class UnavailableError extends DomainError {
    override readonly name = 'UnavailableError';
    readonly kind = 'unavailable';

    constructor(
        readonly code: string,
        message: string,
        /** What `Retry-After` tells the client: seconds to wait before the next try. */
        readonly retryAfterSeconds: number,
    ) {
        super(message);
    }
}
