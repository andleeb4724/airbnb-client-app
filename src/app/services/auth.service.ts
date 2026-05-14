import { Injectable } from '@angular/core';
import { OAuthService } from 'angular-oauth2-oidc';
import { authConfig } from '../auth/auth.config';

@Injectable({ providedIn: 'root' })
export class AuthService {

  constructor(private oauthService: OAuthService) {}

  async initialize(): Promise<void> {
    this.oauthService.configure(authConfig);
    await this.oauthService.loadDiscoveryDocumentAndTryLogin();
    this.oauthService.setupAutomaticSilentRefresh();
  }

  login(): void {
    this.oauthService.initCodeFlow();
  }

  logout(): void {
    this.oauthService.logOut();
  }

  get isLoggedIn(): boolean {
    return this.oauthService.hasValidAccessToken();
  }

  get accessToken(): string {
    return this.oauthService.getAccessToken();
  }

  get userId(): string | null {
    const claims = this.oauthService.getIdentityClaims() as Record<string, unknown>;
    return claims ? (claims['sub'] as string) : null;
  }

  get fullName(): string | null {
    const claims = this.oauthService.getIdentityClaims() as Record<string, unknown>;
    if (!claims) return null;
    return (claims['given_name'] as string) ?? (claims['name'] as string) ?? null;
  }

  get role(): string | null {
    const claims = this.oauthService.getIdentityClaims() as Record<string, unknown>;
    if (!claims) return null;
    const role = claims['role'];
    if (Array.isArray(role)) return role[0] ?? null;
    return (role as string) ?? null;
  }

  get isHost(): boolean  { return this.role === 'Host'; }
  get isGuest(): boolean { return this.role === 'Guest'; }
}
