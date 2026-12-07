import { Module } from '@nestjs/common';
import { MemoryStatementAccountReader } from './adapters/memory/memory-account.reader.js';
import { MemoryMovementReader } from './adapters/memory/memory-movement.reader.js';
import { StatementsController } from './http/statements.controller.js';
import { STATEMENT_ACCOUNT_READER } from './ports/account.reader.js';
import { MOVEMENT_READER } from './ports/movement.reader.js';
import { StatementsService } from './statements.service.js';

@Module({
    controllers: [StatementsController],
    providers: [
        StatementsService,
        { provide: STATEMENT_ACCOUNT_READER, useClass: MemoryStatementAccountReader },
        { provide: MOVEMENT_READER, useClass: MemoryMovementReader },
    ],
})
export class StatementsModule {}
