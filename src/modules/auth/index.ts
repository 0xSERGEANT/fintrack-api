/** Public API of the auth module; other modules import only from here (rule B1). */
export { AuthModule } from './auth.module.js';
export type { AccessToken } from './domain/access-token.js';
export type { TokenSigner } from './ports/token-signer.js';
