# Angular Migration Guide — Switching to OAuth / OIDC

This document describes every change required in the Angular frontend to replace
the direct username/password login flow with the OAuth 2.0 Authorization Code + PKCE
flow driven by Duende IdentityServer.

---

## What Changes and Why

| Before | After |
|---|---|
| `POST /api/auth/login` with email + password | Redirect browser to IdentityServer login page |
| Manually store the raw JWT in `localStorage` | `angular-oauth2-oidc` manages tokens (access + refresh + id) |
| Attach token manually in `HttpClient` interceptor | Library-provided interceptor or same manual interceptor with new token source |
| `POST /api/auth/register` from Angular | User registers on IdentityServer's `/Account/Register` page |
| Parse claims from token string | Library exposes typed claims from the identity token |
| Hard logout (clear `localStorage`) | Call library's `logOut()` — hits IS `end_session_endpoint` |

---

## Step 1 — Install the OIDC Library

```bash
npm install angular-oauth2-oidc
```

---

## Step 2 — Create the Auth Configuration

Create `src/app/auth/auth.config.ts`:

```typescript
import { AuthConfig } from 'angular-oauth2-oidc';

export const authConfig: AuthConfig = {
  // Must match IssuerUri in AirBnb.IdentityServer/Program.cs
  issuer: 'https://localhost:5001',

  // Must match ClientId in AirBnb.IdentityServer/Config.cs
  clientId: 'angular-app',

  // Must match RedirectUris in Config.cs
  redirectUri: window.location.origin + '/auth/callback',

  // Must match PostLogoutRedirectUris in Config.cs
  postLogoutRedirectUri: window.location.origin,

  // Must match AllowedScopes in Config.cs
  scope: 'openid profile email airbnb.api offline_access',

  responseType: 'code',        // Authorization Code flow
  usePkce: true,               // PKCE — mandatory for SPAs

  // Automatically refresh the access token before it expires
  sessionChecksEnabled: false,
  clearHashAfterLogin: false,

  // Development only — remove in production
  requireHttps: false,
};
```

---

## Step 3 — Bootstrap the Library

### Standalone app (Angular 17+) — `src/app/app.config.ts`

```typescript
import { ApplicationConfig, importProvidersFrom } from '@angular/core';
import { provideRouter } from '@angular/router';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { OAuthModule } from 'angular-oauth2-oidc';
import { routes } from './app.routes';
import { authInterceptor } from './auth/auth.interceptor';

export const appConfig: ApplicationConfig = {
  providers: [
    provideRouter(routes),
    provideHttpClient(withInterceptors([authInterceptor])),
    importProvidersFrom(OAuthModule.forRoot({
      resourceServer: {
        allowedUrls: ['http://localhost:5200/api'],  // your API base URL
        sendAccessToken: true,
      },
    })),
  ],
};
```

### NgModule app (Angular < 17) — `src/app/app.module.ts`

```typescript
import { OAuthModule } from 'angular-oauth2-oidc';
import { HttpClientModule } from '@angular/common/http';

@NgModule({
  imports: [
    HttpClientModule,
    OAuthModule.forRoot({
      resourceServer: {
        allowedUrls: ['http://localhost:5200/api'],
        sendAccessToken: true,
      },
    }),
  ],
})
export class AppModule {}
```

---

## Step 4 — Create the Auth Service

Create `src/app/auth/auth.service.ts`:

```typescript
import { Injectable } from '@angular/core';
import { OAuthService } from 'angular-oauth2-oidc';
import { authConfig } from './auth.config';
import { Router } from '@angular/router';

@Injectable({ providedIn: 'root' })
export class AuthService {
  constructor(private oauthService: OAuthService, private router: Router) {}

  async initialize(): Promise<void> {
    this.oauthService.configure(authConfig);

    // Download the discovery document from IdentityServer.
    // This fetches /.well-known/openid-configuration which provides
    // the authorization_endpoint, token_endpoint, jwks_uri, etc.
    await this.oauthService.loadDiscoveryDocumentAndTryLogin();

    // Silently refresh the access token 60 seconds before it expires.
    this.oauthService.setupAutomaticSilentRefresh();
  }

  login(): void {
    // Redirects the browser to IdentityServer's login page.
    // The library handles PKCE code_verifier / code_challenge automatically.
    this.oauthService.initCodeFlow();
  }

  logout(): void {
    // Redirects to IdentityServer's end_session_endpoint, which clears
    // the IdentityServer session cookie and redirects back to postLogoutRedirectUri.
    this.oauthService.logOut();
  }

  get isLoggedIn(): boolean {
    return this.oauthService.hasValidAccessToken();
  }

  get accessToken(): string {
    return this.oauthService.getAccessToken();
  }

  // The 'sub' claim — the user's unique ID. Use this wherever the API
  // previously expected User.FindFirstValue(ClaimTypes.NameIdentifier).
  get userId(): string | null {
    const claims = this.oauthService.getIdentityClaims() as Record<string, unknown>;
    return claims ? (claims['sub'] as string) : null;
  }

  get fullName(): string | null {
    const claims = this.oauthService.getIdentityClaims() as Record<string, unknown>;
    return claims ? (claims['given_name'] as string ?? claims['name'] as string) : null;
  }

  // Returns the user's role: 'Host', 'Guest', or null.
  get role(): string | null {
    const claims = this.oauthService.getIdentityClaims() as Record<string, unknown>;
    if (!claims) return null;
    const role = claims['role'];
    if (Array.isArray(role)) return role[0] ?? null;
    return role as string ?? null;
  }

  get isHost(): boolean  { return this.role === 'Host'; }
  get isGuest(): boolean { return this.role === 'Guest'; }
}
```

---

## Step 5 — Initialize Auth on App Start

### Standalone app — `src/app/app.component.ts`

```typescript
import { Component, OnInit } from '@angular/core';
import { AuthService } from './auth/auth.service';

@Component({ selector: 'app-root', templateUrl: './app.component.html' })
export class AppComponent implements OnInit {
  constructor(private authService: AuthService) {}

  async ngOnInit(): Promise<void> {
    // Must be called once at app startup before any route guards run.
    await this.authService.initialize();
  }
}
```

Alternatively use an `APP_INITIALIZER` so guards work on first load:

```typescript
// app.config.ts
import { APP_INITIALIZER } from '@angular/core';
import { AuthService } from './auth/auth.service';

function initializeAuth(authService: AuthService) {
  return () => authService.initialize();
}

export const appConfig: ApplicationConfig = {
  providers: [
    // ... other providers
    {
      provide: APP_INITIALIZER,
      useFactory: initializeAuth,
      deps: [AuthService],
      multi: true,
    },
  ],
};
```

---

## Step 6 — Create the Callback Route

After the user logs in, IdentityServer redirects to `/auth/callback?code=...&state=...`.
The library handles exchanging the code for tokens — you just need a route and a minimal component.

Create `src/app/auth/callback/callback.component.ts`:

```typescript
import { Component, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { OAuthService } from 'angular-oauth2-oidc';

@Component({
  standalone: true,
  template: '<p>Completing sign-in…</p>',
})
export class CallbackComponent implements OnInit {
  constructor(private oauthService: OAuthService, private router: Router) {}

  async ngOnInit(): Promise<void> {
    // The library already called tryLogin() in initialize(), so by the time
    // this component loads the tokens are already stored. Just navigate home.
    await this.router.navigate(['/']);
  }
}
```

Add the route in `app.routes.ts`:

```typescript
import { CallbackComponent } from './auth/callback/callback.component';

export const routes: Routes = [
  { path: 'auth/callback', component: CallbackComponent },
  // ... other routes
];
```

---

## Step 7 — HTTP Interceptor

The `OAuthModule.forRoot({ resourceServer: { allowedUrls, sendAccessToken: true } })` in
Step 3 already adds the `Authorization: Bearer` header automatically for the configured URLs.

If you prefer a manual interceptor (e.g., for finer control):

Create `src/app/auth/auth.interceptor.ts`:

```typescript
import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { OAuthService } from 'angular-oauth2-oidc';

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const oauthService = inject(OAuthService);
  const token = oauthService.getAccessToken();

  if (token) {
    const authReq = req.clone({
      setHeaders: { Authorization: `Bearer ${token}` },
    });
    return next(authReq);
  }

  return next(req);
};
```

Register it in `provideHttpClient(withInterceptors([authInterceptor]))` (see Step 3).

> **Note:** Do NOT use both the automatic `sendAccessToken: true` setting AND the
> manual interceptor at the same time — the header would be set twice.

---

## Step 8 — Route Guards

Replace the old `AuthGuard` (which checked `localStorage` for a token) with one that
uses the OIDC library.

Create `src/app/auth/auth.guard.ts`:

```typescript
import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from './auth.service';

export const authGuard: CanActivateFn = () => {
  const authService = inject(AuthService);
  const router = inject(Router);

  if (authService.isLoggedIn) return true;

  // Save the attempted URL so we can redirect after login (optional)
  // Not needed with OIDC — the 'state' param handles this automatically.
  authService.login();
  return false;
};

export const hostGuard: CanActivateFn = () => {
  const authService = inject(AuthService);
  if (authService.isLoggedIn && authService.isHost) return true;
  inject(Router).navigate(['/']);
  return false;
};
```

Apply to protected routes:

```typescript
{
  path: 'host/dashboard',
  component: HostDashboardComponent,
  canActivate: [hostGuard],
}
```

---

## Step 9 — Login / Logout Buttons

Remove the old login form component entirely. Replace with:

```typescript
// In any component (e.g., NavbarComponent)
import { AuthService } from '../auth/auth.service';

@Component({ ... })
export class NavbarComponent {
  constructor(public authService: AuthService) {}
}
```

```html
<!-- navbar.component.html -->
<ng-container *ngIf="authService.isLoggedIn; else loginBlock">
  <span>{{ authService.fullName }}</span>
  <button (click)="authService.logout()">Sign out</button>
</ng-container>
<ng-template #loginBlock>
  <button (click)="authService.login()">Sign in</button>
</ng-template>
```

---

## Step 10 — Remove Old Auth Code

Delete these files / code from the Angular project:

| What to delete | Why |
|---|---|
| `auth.service.ts` (old, using `POST /api/auth/login`) | Replaced by new `AuthService` in Step 4 |
| `login.component.ts` + `login.component.html` | Login is now on IdentityServer's page |
| `register.component.ts` + template | Registration is now on IdentityServer's `/Account/Register` page |
| `jwt.interceptor.ts` (the old one) | Replaced by Step 7 interceptor |
| `auth.guard.ts` (the old one) | Replaced by Step 8 guards |
| Any `localStorage.getItem('token')` calls | Use `oauthService.getAccessToken()` |
| Any `localStorage.setItem('token', ...)` calls | Library manages token storage |
| The `/login` route | No longer needed |
| The `/register` route | No longer needed (or redirect to IS) |

---

## Step 11 — Environment Configuration

Add the IdentityServer URL to your environment files so it's not hard-coded.

`src/environments/environment.ts`:

```typescript
export const environment = {
  production: false,
  apiUrl: 'http://localhost:5200/api',
  identityServerUrl: 'https://localhost:5001',
};
```

Update `auth.config.ts` to use it:

```typescript
import { environment } from '../../environments/environment';

export const authConfig: AuthConfig = {
  issuer: environment.identityServerUrl,
  // ...
};
```

---

## Complete Auth Flow (what happens step by step)

```
1. User clicks "Sign in"
   ↓
2. authService.login() → library builds authorization URL:
   https://localhost:5001/connect/authorize
     ?client_id=angular-app
     &response_type=code
     &scope=openid profile email airbnb.api offline_access
     &redirect_uri=http://localhost:4200/auth/callback
     &state=<random>
     &code_challenge=<PKCE challenge>
     &code_challenge_method=S256
   ↓
3. Browser redirects to IdentityServer login page
   ↓
4. User enters credentials → IdentityServer validates against AspNetUsers table
   ↓
5. IdentityServer redirects to http://localhost:4200/auth/callback
     ?code=<authorization code>
     &state=<same random>
   ↓
6. Angular CallbackComponent loads → library exchanges code for tokens via:
   POST https://localhost:5001/connect/token
     code=<code>
     code_verifier=<PKCE verifier>
     grant_type=authorization_code
     client_id=angular-app
   ↓
7. IdentityServer returns:
   { access_token, id_token, refresh_token, expires_in }
   ↓
8. Library stores tokens in sessionStorage / memory
   ↓
9. Every API call: Authorization: Bearer <access_token>
   API validates token against IS public key
   API reads role claim → [Authorize(Roles = "Host")] works as before
   ↓
10. access_token expires → library silently refreshes via refresh_token
   ↓
11. User clicks "Sign out" → authService.logout()
    → browser redirects to https://localhost:5001/connect/endsession
    → IS clears its cookie
    → redirects back to http://localhost:4200
```

---

## Key Differences from the Old JWT Flow

| Old (custom JWT) | New (OIDC) |
|---|---|
| Token issued by `POST /api/auth/login` | Token issued by IdentityServer |
| Symmetric HMAC-SHA256 (shared secret) | Asymmetric RS256 (IS has private key, API has public key) |
| Token stored in `localStorage` manually | Managed by `angular-oauth2-oidc` library |
| No refresh tokens | Refresh tokens — users stay logged in for up to 15 days |
| No logout on IS side (token just expires) | True logout via `end_session_endpoint` |
| Username/password sent to API | Credentials never reach the API — only to IdentityServer |

---

## Troubleshooting

| Problem | Cause | Fix |
|---|---|---|
| `401` on API calls | Access token not attached | Check `allowedUrls` includes your API base URL |
| Discovery document fails | HTTPS cert not trusted | Add `requireHttps: false` in `authConfig` (dev only) |
| `invalid_client` from IS | `clientId` mismatch | Check `ClientId` in `Config.cs` matches `clientId` in `authConfig` |
| Redirect URI mismatch | URI not in `RedirectUris` in `Config.cs` | Add the exact URI (including trailing slash if any) |
| Roles missing from token | `role` not in `ApiScope` claims | Verify `Config.ApiScopes` includes `"role"` in user claims |
| Token not refreshing | `offline_access` scope missing | Add `offline_access` to `scope` in `authConfig` |
