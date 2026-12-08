import { Module } from '@nestjs/common';
import { provideAdapter } from '../../common/index.js';
import { AccountsModule } from '../accounts/index.js';
import { MemoryTransferRepository } from './adapters/memory/memory-transfer.repository.js';
import { PostgresTransferRepository } from './adapters/postgres/postgres-transfer.repository.js';
import { TransfersController } from './http/transfers.controller.js';
import { TRANSFER_REPOSITORY } from './ports/transfer.repository.js';
import { TransfersService } from './transfers.service.js';

@Module({
    imports: [AccountsModule],
    controllers: [TransfersController],
    providers: [
        TransfersService,
        provideAdapter(TRANSFER_REPOSITORY, {
            memory: MemoryTransferRepository,
            postgres: PostgresTransferRepository,
        }),
    ],
})
export class TransfersModule {}
