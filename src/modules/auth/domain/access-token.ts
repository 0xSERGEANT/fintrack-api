/** A signed JWT access token for the single user. */
export interface AccessToken {
    readonly token: string;
    readonly expiresAt: Date;
}
