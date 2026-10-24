import { Module } from '@nestjs/common';
import { AccountsModule } from '../accounts/index.js';
import { TransfersController } from './http/transfers.controller.js';
import { TransfersService } from './transfers.service.js';

@Module({
    imports: [AccountsModule],
    controllers: [TransfersController],
    providers: [TransfersService],
})
export class TransfersModule {}
