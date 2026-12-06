/** A signed JWT access token for the single user. */
export interface AccessToken {
    readonly token: string;
    readonly expiresAt: Date;
}

/** What `POST /auth/login` answers. */
export interface AccessTokenView {
    readonly accessToken: string;
    readonly expiresAt: string;
}

export function toAccessTokenView(token: AccessToken): AccessTokenView {
    return { accessToken: token.token, expiresAt: token.expiresAt.toISOString() };
}
