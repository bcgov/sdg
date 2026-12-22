import { createParamDecorator, type ExecutionContext } from '@nestjs/common';

import type { CallerRequest } from './caller.js';
import type { AdmittedCaller } from './console-gate.js';

/** The request once the console gate admitted its caller: who they are rides along for the handler. */
export interface AdmittedRequest extends CallerRequest {
  admitted?: AdmittedCaller;
}

/** The caller the console gate admitted for this request. Use it only on routes behind `ConsoleGuard`. */
export const CurrentAdmittedCaller: () => ParameterDecorator = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AdmittedCaller => {
    const { admitted } = context.switchToHttp().getRequest<AdmittedRequest>();
    if (admitted === undefined) throw new Error('@CurrentAdmittedCaller() used on a route without ConsoleGuard');
    return admitted;
  },
);
