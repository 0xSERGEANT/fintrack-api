import { Controller, Get } from '@nestjs/common';
import { HealthCheck, HealthCheckService, type HealthCheckResult } from '@nestjs/terminus';
import { SkipThrottle } from '@nestjs/throttler';

// Probes poll often; a 429 here would look like an outage.
@SkipThrottle()
@Controller('health')
export class HealthController {
    constructor(private readonly health: HealthCheckService) {}

    @Get()
    @HealthCheck()
    check(): Promise<HealthCheckResult> {
        return this.health.check([]);
    }
}
