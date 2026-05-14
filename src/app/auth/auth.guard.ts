import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../services/auth.service';

export const authGuard: CanActivateFn = () => {
  const authService = inject(AuthService);

  if (authService.isLoggedIn) return true;

  authService.login();
  return false;
};

export const hostGuard: CanActivateFn = () => {
  const authService = inject(AuthService);

  if (authService.isLoggedIn && authService.isHost) return true;

  inject(Router).navigate(['/']);
  return false;
};
