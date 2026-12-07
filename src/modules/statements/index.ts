/** Public API of the statements module; other modules import only from here (rule B1). */
export { StatementsModule } from './statements.module.js';
/** @public A port: adapters implement it, and the module wires one of them. */
export type { StatementAccountReader } from './ports/account.reader.js';
/** @public A port: adapters implement it, and the module wires one of them. */
export type { MovementReader } from './ports/movement.reader.js';
