import { Module } from '@nestjs/common';
import { AccountsModule } from '../accounts/index.js';
import { MemoryTransferRepository } from './adapters/memory/memory-transfer.repository.js';
import { TransfersController } from './http/transfers.controller.js';
import { TRANSFER_REPOSITORY } from './ports/transfer.repository.js';
import { TransfersService } from './transfers.service.js';

@Module({
    imports: [AccountsModule],
    controllers: [TransfersController],
    providers: [
        TransfersService,
        { provide: TRANSFER_REPOSITORY, useClass: MemoryTransferRepository },
    ],
})
export class TransfersModule {}
