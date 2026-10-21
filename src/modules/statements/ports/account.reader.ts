/**
 * The account a statement is built for, read from accounts. A reader port (rule B3), so statements
 * does not import accounts.
 */
export interface StatementAccountReader {
    findAccount(
        accountId: string,
    ): Promise<{ readonly id: string; readonly currency: string } | null>;
}
