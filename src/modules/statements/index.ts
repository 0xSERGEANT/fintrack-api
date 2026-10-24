/** Public API of the statements module; other modules import only from here (rule B1). */
export { StatementsModule } from './statements.module.js';
/** @public A port: an adapter implements it in task #2, so nothing imports it yet. */
export type { StatementAccountReader } from './ports/account.reader.js';
/** @public A port: an adapter implements it in task #2, so nothing imports it yet. */
export type { MovementReader } from './ports/movement.reader.js';
