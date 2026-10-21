/** Public API of the statements module; other modules import only from here (rule B1). */
export type { Movement, Statement } from './domain/statement.js';
export type { StatementAccountReader } from './ports/account.reader.js';
export type { MovementReader } from './ports/movement.reader.js';
export { StatementsModule } from './statements.module.js';
