import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-logo',
  imports: [RouterLink],
  template: `
    <a routerLink="/harta" class="logo">
      <svg width="26" height="26" viewBox="0 0 26 26" aria-hidden="true">
        <circle cx="13" cy="13" r="11" fill="none" stroke="currentColor" stroke-width="1.6" />
        <path
          d="M13 6.5c-2.6 0-4.5 1.9-4.5 4.4 0 3.3 4.5 8.1 4.5 8.1s4.5-4.8 4.5-8.1c0-2.5-1.9-4.4-4.5-4.4z"
          fill="var(--pua-accent)"
        />
        <circle cx="13" cy="10.9" r="1.6" fill="var(--pua-suprafata)" />
      </svg>
      <span>PeUndeAmFost</span>
    </a>
  `,
  styles: `
    .logo {
      display: inline-flex;
      align-items: center;
      gap: 10px;
      color: var(--pua-cerneala);
      text-decoration: none;
      font-family: var(--pua-font-titlu);
      font-weight: 600;
      font-size: 22px;
      letter-spacing: -0.02em;
      border-radius: 4px;
    }
  `,
})
export class Logo {}
