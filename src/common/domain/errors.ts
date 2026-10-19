/**
 * Errors raised by domain rules. They name what went wrong, not how to answer it: the HTTP layer
 * maps each kind to a status code, so domain code stays free of HTTP.
 */
export type DomainErrorKind = 'invalid' | 'not_found' | 'conflict';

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
