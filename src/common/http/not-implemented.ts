import { applyDecorators, NotImplementedException } from '@nestjs/common';
import { ApiNotImplementedResponse } from '@nestjs/swagger';

const DETAIL = 'This endpoint is specified but not implemented yet';

/** Ends a task #1 endpoint: answered as 501 problem+json by the global filter. */
export function notImplemented(): never {
    throw new NotImplementedException(DETAIL);
}

/** Documents in OpenAPI that every endpoint of the controller answers 501 for now. */
export function SpecifiedNotImplemented(): ClassDecorator {
    return applyDecorators(ApiNotImplementedResponse({ description: DETAIL }));
}
