/** An account of the user in one currency. An archived account keeps its history. */
export interface Account {
    readonly id: string;
    readonly name: string;
    /** ISO 4217 code; every amount on the account is in this currency. */
    readonly currency: string;
    readonly archivedAt: Date | null;
}
