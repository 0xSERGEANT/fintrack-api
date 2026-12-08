import {
    type CallHandler,
    type ExecutionContext,
    Injectable,
    Logger,
    type NestInterceptor,
} from '@nestjs/common';
import { catchError, type Observable, throwError } from 'rxjs';
import { UnavailableError } from '../common/index.js';
import { mapStorageError } from './postgres-errors.js';

/**
 * Applies `mapStorageError` to whatever a handler raises, reads included: a list outside a
 * transaction meets a dead database as well as a write does. An outage is logged once, as a
 * warning with its code, and never with the SQL or the connection string.
 */
@Injectable()
export class StorageErrorInterceptor implements NestInterceptor {
    private readonly logger = new Logger('Storage');

    intercept(_context: ExecutionContext, next: CallHandler): Observable<unknown> {
        return next.handle().pipe(
            catchError((error: unknown) => {
                const mapped = mapStorageError(error);
                if (mapped instanceof UnavailableError) {
                    this.logger.warn(`${mapped.code}: ${mapped.message}`);
                }
                return throwError(() => mapped);
            }),
        );
    }
}
