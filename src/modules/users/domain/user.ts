/** The single user of the API. */
export interface User {
    readonly id: string;
    readonly email: string;
    /** argon2 hash; the password itself is never stored. */
    readonly passwordHash: string;
}
