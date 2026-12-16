/** The types of load-data.mjs, for its test. */
export interface Row {
    id: string;
}
export interface TransferRow extends Row {
    fromAccountId: string;
    toAccountId: string;
}
export interface MovementRow extends Row {
    occurredAt: string;
}
export const FROM: number;
export const TO: number;
export function dataSet(): {
    accounts: Row[];
    categories: Row[];
    transactions: MovementRow[];
    transfers: TransferRow[];
    budgets: Row[];
};
