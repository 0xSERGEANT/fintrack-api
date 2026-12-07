/** Injection token of the `StatementAccountReader` adapter. */
export const STATEMENT_ACCOUNT_READER = Symbol('StatementAccountReader');

/**
 * The account of the user a statement is built for, read from accounts; null when it is unknown
 * or another user's. A reader port (rule B3), so statements does not import accounts.
 * @public A port: adapters implement it, and the module wires one of them.
 */
export interface StatementAccountReader {
    findAccount(
        userId: string,
        accountId: string,
    ): Promise<{ readonly id: string; readonly currency: string } | null>;
}
