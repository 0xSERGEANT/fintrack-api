/** Public API of the auth module; other modules import only from here (rule B1). */
export { AuthModule } from './auth.module.js';
/** @public A port: the JWT adapter implements it. */
export type { TokenSigner } from './ports/token-signer.js';
