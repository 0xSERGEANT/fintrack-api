/** The single user of the API. */
export interface User {
    readonly id: string;
    readonly email: string;
    /** argon2 hash; the password itself is never stored. */
    readonly passwordHash: string;
}

/** What the API shows of a user: never the hash. */
export interface UserView {
    readonly id: string;
    readonly email: string;
}

export function toUserView(user: User): UserView {
    return { id: user.id, email: user.email };
}

/** Emails are compared in lower case, as mail systems treat the local part alike in practice. */
export function normalizeEmail(email: string): string {
    return email.trim().toLowerCase();
}
