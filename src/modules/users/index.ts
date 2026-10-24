/** Public API of the users module; other modules import only from here (rule B1). */
export { UsersModule } from './users.module.js';
export { UsersService } from './users.service.js';
/** @public A port: an adapter implements it in task #2, so nothing imports it yet. */
export type { PasswordHasher } from './ports/password-hasher.js';
/** @public A port: an adapter implements it in task #2, so nothing imports it yet. */
export type { UserRepository } from './ports/user.repository.js';
