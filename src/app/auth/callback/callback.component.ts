import { Component, OnInit } from '@angular/core';
import { Router } from '@angular/router';

@Component({
  selector: 'app-callback',
  template: '<p>Completing sign-in...</p>',
})
export class CallbackComponent implements OnInit {
  constructor(private router: Router) {}

  async ngOnInit(): Promise<void> {
    // Tokens are already stored by the library when initialize() ran in APP_INITIALIZER.
    await this.router.navigate(['/']);
  }
}
