import { ArgumentsHost } from '@nestjs/common';
import { MatchTrackingHttpExceptionFilter } from './match-tracking-http-exception.filter';
import { MatchTrackingAlreadyStartedError, MatchTrackingMatchNotFoundError } from './match-tracking.errors';

describe('MatchTrackingHttpExceptionFilter', () => {
  it('translates domain errors to their HTTP status', () => {
    const json = jest.fn();
    const status = jest.fn().mockReturnValue({ json });
    const host = { switchToHttp: () => ({ getResponse: () => ({ status }) }) } as unknown as ArgumentsHost;
    const filter = new MatchTrackingHttpExceptionFilter();
    filter.catch(new MatchTrackingMatchNotFoundError(9, 1), host);
    expect(status).toHaveBeenCalledWith(404);
    expect(json).toHaveBeenCalledWith({ statusCode: 404, message: 'Partido con id 9 no encontrado en el torneo 1' });
    filter.catch(new MatchTrackingAlreadyStartedError(9), host);
    expect(status).toHaveBeenLastCalledWith(409);
  });
});
