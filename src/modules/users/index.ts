/** Public API of the users module; other modules import only from here (rule B1). */
export type { User } from './domain/user.js';
export type { PasswordHasher } from './ports/password-hasher.js';
export type { UserRepository } from './ports/user.repository.js';
export { UsersModule } from './users.module.js';
export { UsersService } from './users.service.js';
