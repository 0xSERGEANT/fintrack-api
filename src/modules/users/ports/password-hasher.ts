/**
 * Password hashing (argon2 in task #2), kept behind a port so domain code never sees the library.
 * @public A port: an adapter implements it in task #2, so nothing imports it yet.
 */
export interface PasswordHasher {
    hash(password: string): Promise<string>;
    verify(passwordHash: string, password: string): Promise<boolean>;
}
