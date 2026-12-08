/** Injection token of the `PasswordHasher` adapter. */
export const PASSWORD_HASHER = Symbol('PasswordHasher');

/**
 * Password hashing (argon2), kept behind a port so domain code never sees the library.
 * @public A port: the argon2 adapter implements it.
 */
export interface PasswordHasher {
    hash(password: string): Promise<string>;
    verify(passwordHash: string, password: string): Promise<boolean>;
}
