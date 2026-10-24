/**
 * The account a statement is built for, read from accounts. A reader port (rule B3), so statements
 * does not import accounts.
 * @public A port: an adapter implements it in task #2, so nothing imports it yet.
 */
export interface StatementAccountReader {
    findAccount(
        accountId: string,
    ): Promise<{ readonly id: string; readonly currency: string } | null>;
}
