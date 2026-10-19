import type { DynamicModule, Provider } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import type { AppConfig } from '../config/config.js';

/** Limits requests per client; an exceeded limit is answered with 429 by the problem+json filter. */
export function throttlingModule(config: AppConfig): DynamicModule {
    return ThrottlerModule.forRoot({
        throttlers: [{ ttl: config.throttle.ttlMs, limit: config.throttle.limit }],
        errorMessage: 'Too many requests; retry later',
    });
}

/** Applies the limit to every route; a route opts out with `@SkipThrottle()`. */
export const THROTTLER_GUARD: Provider = { provide: APP_GUARD, useClass: ThrottlerGuard };
