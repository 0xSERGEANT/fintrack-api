import { Module } from '@nestjs/common';
import { provideAdapter } from '../../common/index.js';
import { MemoryStatementAccountReader } from './adapters/memory/memory-account.reader.js';
import { MemoryMovementReader } from './adapters/memory/memory-movement.reader.js';
import { PostgresStatementAccountReader } from './adapters/postgres/postgres-account.reader.js';
import { PostgresMovementReader } from './adapters/postgres/postgres-movement.reader.js';
import { StatementsController } from './http/statements.controller.js';
import { STATEMENT_ACCOUNT_READER } from './ports/account.reader.js';
import { MOVEMENT_READER } from './ports/movement.reader.js';
import { StatementsService } from './statements.service.js';

@Module({
    controllers: [StatementsController],
    providers: [
        StatementsService,
        provideAdapter(STATEMENT_ACCOUNT_READER, {
            memory: MemoryStatementAccountReader,
            postgres: PostgresStatementAccountReader,
        }),
        provideAdapter(MOVEMENT_READER, {
            memory: MemoryMovementReader,
            postgres: PostgresMovementReader,
        }),
    ],
})
export class StatementsModule {}
