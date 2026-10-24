/** Public API of the auth module; other modules import only from here (rule B1). */
export { AuthModule } from './auth.module.js';
/** @public A port: an adapter implements it in task #2, so nothing imports it yet. */
export type { TokenSigner } from './ports/token-signer.js';
