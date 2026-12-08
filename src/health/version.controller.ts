import { Controller, Get } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { Public } from '../common/index.js';
import { BUILD_SHA } from './build-info.generated.js';

/** Which commit this build is made from; the sha is written at build time, not read from .git. */
@Public()
@SkipThrottle()
@Controller('version')
export class VersionController {
    @Get()
    version(): { sha: string } {
        return { sha: BUILD_SHA };
    }
}
