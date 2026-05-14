import { AuthConfig } from 'angular-oauth2-oidc';
import { environment } from '../../environments/environment';

export const authConfig: AuthConfig = {
  issuer: environment.identityServerUrl,

  clientId: 'angular-app',

  redirectUri: window.location.origin + '/auth/callback',

  postLogoutRedirectUri: window.location.origin,

  scope: 'openid profile email airbnb.api offline_access',

  responseType: 'code',
  usePkce: true,

  sessionChecksEnabled: false,
  clearHashAfterLogin: false,

  // Dev only — remove in production
  requireHttps: false,
};
