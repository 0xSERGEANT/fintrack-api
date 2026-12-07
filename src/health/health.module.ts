import { Module } from '@nestjs/common';
import { TerminusModule } from '@nestjs/terminus';
import { HealthController } from './health.controller.js';
import { VersionController } from './version.controller.js';

@Module({
    imports: [TerminusModule],
    controllers: [HealthController, VersionController],
})
export class HealthModule {}
