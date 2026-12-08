import { Controller, Get, Optional } from '@nestjs/common';
import {
    HealthCheck,
    HealthCheckService,
    type HealthCheckResult,
    HealthIndicatorService,
} from '@nestjs/terminus';
import { SkipThrottle } from '@nestjs/throttler';
import { Public } from '../common/index.js';
import { PrismaService } from '../storage/index.js';

// Probes poll often; a 429 here would look like an outage.
@Public()
@SkipThrottle()
@Controller('health')
export class HealthController {
    constructor(
        private readonly health: HealthCheckService,
        private readonly indicators: HealthIndicatorService,
        // Only the postgres storage has a database to ask; the in-memory one is always ready.
        @Optional() private readonly prisma?: PrismaService,
    ) {}

    /** Liveness: the process answers. It asks nothing of the database, so an outage never restarts the app. */
    @Get()
    @HealthCheck()
    check(): Promise<HealthCheckResult> {
        return this.health.check([]);
    }

    /** Readiness: the database answers now. 503 while it does not, 200 again when it is back. */
    @Get('ready')
    @HealthCheck()
    ready(): Promise<HealthCheckResult> {
        return this.health.check([
            async () => {
                const database = this.indicators.check('database');
                try {
                    await this.prisma?.ping();
                    return database.up();
                } catch {
                    return database.down();
                }
            },
        ]);
    }
}
