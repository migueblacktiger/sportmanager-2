import { ArgumentsHost, Catch, ExceptionFilter } from '@nestjs/common';
import type { Response } from 'express';
import { MatchTrackingError } from './match-tracking.errors';

@Catch(MatchTrackingError)
export class MatchTrackingHttpExceptionFilter implements ExceptionFilter {
  catch(exception: MatchTrackingError, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    response.status(exception.status).json({ statusCode: exception.status, message: exception.message });
  }
}
