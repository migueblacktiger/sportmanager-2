import { inject } from '@angular/core';
import { HttpErrorResponse, type HttpInterceptorFn } from '@angular/common/http';
import { catchError, throwError } from 'rxjs';
import { TOKEN_KEY } from './api.config';
import { AuthSessionState } from './auth-session-state.service';
import { COMUNICACION_API_URL } from './comunicacion-api.config';

export const comunicacionAuthInterceptor: HttpInterceptorFn = (request, next) => {
  if (request.url !== COMUNICACION_API_URL && !request.url.startsWith(`${COMUNICACION_API_URL}/`)) return next(request);
  const sessionState = inject(AuthSessionState);
  const token = localStorage.getItem(TOKEN_KEY);
  if (!token) return next(request);

  return next(request.clone({ setHeaders: { Authorization: `Bearer ${token}` } })).pipe(catchError((error: unknown) => {
    if (error instanceof HttpErrorResponse && error.status === 401 && localStorage.getItem(TOKEN_KEY) === token) {
      sessionState.invalidate();
    }
    return throwError(() => error);
  }));
};
