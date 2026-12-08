/** Public API of the users module; other modules import only from here (rule B1). */
export { UsersModule } from './users.module.js';
export { UsersService } from './users.service.js';
/** @public A port: adapters implement it, and the module wires one of them. */
export type { PasswordHasher } from './ports/password-hasher.js';
/** @public A port: adapters implement it, and the module wires one of them. */
export type { UserRepository } from './ports/user.repository.js';
