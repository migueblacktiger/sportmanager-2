import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { Observable, catchError, throwError } from 'rxjs';
import { API_URL, TOKEN_KEY } from './api.config';
import { AuthSessionState } from './auth-session-state.service';
import { shouldInvalidateSession, userFacingHttpError } from './http-error-policy';

/* ---------- Modelos (espejo de los DTO del backend) ---------- */
export interface UserDto { id: number; name: string; email: string; }
export interface ProfileDto { id: number; userId: number; phone: string; birthDate: string; }
export interface UserDetailDto extends UserDto { profile: ProfileDto | null; }
export interface RoleDto { id: number; name: string; description: string; }
export interface PermissionDto { id: number; url: string; method: string; model: string; }
export interface UserRoleDto { id: number; userId: number; role: RoleDto; }
export interface RolePermissionDto { id: number; roleId: number; permission: PermissionDto; }
export interface AuthResponse {
  token: string;
  expiration: string;
  user: UserDto;
  roles: RoleDto[];
  permissions: PermissionDto[];
}
export interface ApiError { errorCase?: string; message?: string; errors?: Record<string, string>; }
export interface TwoFactorChallenge {
  twoFactorRequired: true;
  challengeId: string;
  expiresAt: string;
  expiresInSeconds: number;
  resendAfterSeconds: number;
  purpose: 'LOGIN' | 'ENABLE' | 'DISABLE';
  maskedEmail: string;
}
export interface TwoFactorSettings { available: boolean; enabled: boolean; configured: boolean; }

/* ---------- Interceptor: adjunta el token de sesión ---------- */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const sessionState = inject(AuthSessionState);
  const token = localStorage.getItem(TOKEN_KEY);
  if (token && req.url.startsWith(API_URL)) {
    req = req.clone({ setHeaders: { Authorization: `Bearer ${token}` } });
  }
  return next(req).pipe(catchError((error: unknown) => {
    if (error instanceof HttpErrorResponse && token
        && localStorage.getItem(TOKEN_KEY) === token
        && req.url.startsWith(`${API_URL}/`)
        && shouldInvalidateSession(error.status, req.url)) {
      sessionState.invalidate();
    }
    return throwError(() => error);
  }));
};

@Injectable({ providedIn: 'root' })
export class ApiService {
  private http = inject(HttpClient);

  /* Autenticación */
  register(body: { name: string; email: string; password: string }): Observable<AuthResponse> {
    return this.http.post<AuthResponse>(`${API_URL}/auth/register`, body);
  }
  login(body: { email: string; password: string }): Observable<AuthResponse | TwoFactorChallenge> {
    return this.http.post<AuthResponse | TwoFactorChallenge>(`${API_URL}/auth/login`, body);
  }
  twoFactorSettings(): Observable<TwoFactorSettings> { return this.http.get<TwoFactorSettings>(`${API_URL}/auth/2fa/settings`); }
  requestTwoFactorChange(password: string, enabled: boolean): Observable<TwoFactorChallenge> {
    return this.http.post<TwoFactorChallenge>(`${API_URL}/auth/2fa/settings/request`, { password, enabled });
  }
  verifyTwoFactor(challengeId: string, code: string, settings: boolean): Observable<AuthResponse | TwoFactorSettings> {
    return this.http.post<AuthResponse | TwoFactorSettings>(`${API_URL}/auth/2fa/${settings ? 'settings/confirm' : 'verify'}`, { challengeId, code });
  }
  resendTwoFactor(challengeId: string, settings: boolean): Observable<TwoFactorChallenge> {
    return this.http.post<TwoFactorChallenge>(`${API_URL}/auth/2fa/${settings ? 'settings/resend' : 'resend'}`, { challengeId });
  }
  cancelTwoFactor(challengeId: string, settings: boolean): Observable<unknown> {
    return this.http.post(`${API_URL}/auth/2fa/${settings ? 'settings/cancel' : 'cancel'}`, { challengeId });
  }
  exchangeFirebaseGoogleToken(body: { idToken: string }): Observable<AuthResponse> {
    return this.http.post<AuthResponse>(`${API_URL}/auth/oauth/firebase`, body);
  }
  me(): Observable<AuthResponse> { return this.http.get<AuthResponse>(`${API_URL}/auth/me`); }
  logout(): Observable<void> { return this.http.post<void>(`${API_URL}/auth/logout`, {}); }
  forgotPassword(email: string): Observable<{ message: string }> {
    return this.http.post<{ message: string }>(`${API_URL}/auth/password/forgot`, { email });
  }
  resetPassword(token: string, password: string): Observable<{ message: string }> {
    return this.http.post<{ message: string }>(`${API_URL}/auth/password/reset`, { token, password });
  }

  /* Usuarios */
  getUsers(): Observable<UserDto[]> { return this.http.get<UserDto[]>(`${API_URL}/users`); }
  getMyUserDetail(): Observable<UserDetailDto> { return this.http.get<UserDetailDto>(`${API_URL}/users/me/detail`); }
  updateMyUser(body: { name: string; email: string; password?: string; currentPassword?: string }): Observable<UserDto> {
    return this.http.put<UserDto>(`${API_URL}/users/me`, body);
  }
  getUserDetail(id: number): Observable<UserDetailDto> { return this.http.get<UserDetailDto>(`${API_URL}/users/${id}/detail`); }
  createUser(body: { name: string; email: string; password: string }): Observable<UserDto> {
    return this.http.post<UserDto>(`${API_URL}/users`, body);
  }
  updateUser(id: number, body: { name: string; email: string; password?: string }): Observable<UserDto> {
    return this.http.put<UserDto>(`${API_URL}/users/${id}`, body);
  }
  deleteUser(id: number): Observable<void> { return this.http.delete<void>(`${API_URL}/users/${id}`); }

  /* Perfiles */
  createProfile(body: { userId: number; phone: string; birthDate: string }): Observable<ProfileDto> {
    return this.http.post<ProfileDto>(`${API_URL}/profiles`, body);
  }
  updateProfile(id: number, body: { phone: string; birthDate: string }): Observable<ProfileDto> {
    return this.http.put<ProfileDto>(`${API_URL}/profiles/${id}`, body);
  }
  saveMyProfile(body: { phone: string; birthDate: string }): Observable<ProfileDto> {
    return this.http.put<ProfileDto>(`${API_URL}/users/me/profile`, body);
  }
  getMyProfilePhoto(): Observable<Blob> {
    return this.http.get(`${API_URL}/users/me/photo`, { responseType: 'blob' });
  }
  saveMyProfilePhoto(photo: File): Observable<void> {
    const body = new FormData();
    body.append('photo', photo);
    return this.http.put<void>(`${API_URL}/users/me/photo`, body);
  }
  deleteMyProfilePhoto(): Observable<void> {
    return this.http.delete<void>(`${API_URL}/users/me/photo`);
  }

  /* Roles */
  getRoles(): Observable<RoleDto[]> { return this.http.get<RoleDto[]>(`${API_URL}/roles`); }
  createRole(body: { name: string; description: string }): Observable<RoleDto> {
    return this.http.post<RoleDto>(`${API_URL}/roles`, body);
  }
  updateRole(id: number, body: { name: string; description: string }): Observable<RoleDto> {
    return this.http.put<RoleDto>(`${API_URL}/roles/${id}`, body);
  }
  deleteRole(id: number): Observable<void> { return this.http.delete<void>(`${API_URL}/roles/${id}`); }

  /* Permisos */
  getPermissions(): Observable<PermissionDto[]> { return this.http.get<PermissionDto[]>(`${API_URL}/permissions`); }
  createPermission(body: { url: string; method: string; model: string }): Observable<PermissionDto> {
    return this.http.post<PermissionDto>(`${API_URL}/permissions`, body);
  }
  updatePermission(id: number, body: { url: string; method: string; model: string }): Observable<PermissionDto> {
    return this.http.put<PermissionDto>(`${API_URL}/permissions/${id}`, body);
  }
  deletePermission(id: number): Observable<void> { return this.http.delete<void>(`${API_URL}/permissions/${id}`); }

  /* Roles de usuario */
  getUserRoles(): Observable<UserRoleDto[]> { return this.http.get<UserRoleDto[]>(`${API_URL}/user-roles`); }
  assignRole(userId: number, roleId: number): Observable<UserRoleDto> {
    return this.http.post<UserRoleDto>(`${API_URL}/user-roles`, { userId, roleId });
  }
  unassignRole(userId: number, roleId: number): Observable<void> {
    return this.http.delete<void>(`${API_URL}/user-roles/${userId}/${roleId}`);
  }

  /* Permisos de rol */
  getRolePermissions(): Observable<RolePermissionDto[]> { return this.http.get<RolePermissionDto[]>(`${API_URL}/role-permissions`); }
  getPermissionsOfRole(roleId: number): Observable<RolePermissionDto[]> {
    return this.http.get<RolePermissionDto[]>(`${API_URL}/role-permissions/roles/${roleId}`);
  }
  replacePermissionsOfRole(roleId: number, permissionIds: number[]): Observable<RolePermissionDto[]> {
    return this.http.put<RolePermissionDto[]>(`${API_URL}/role-permissions/roles/${roleId}`, { permissionIds });
  }

  /* Mensaje legible a partir de un error HTTP */
  errorMessage(e: unknown): string {
    const err = e as HttpErrorResponse;
    const body = (err?.error ?? {}) as ApiError;
    return userFacingHttpError(err?.status ?? 0, err?.url ?? '', body);
  }
}
