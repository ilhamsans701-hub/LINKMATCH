import { Component } from '@angular/core';

@Component({
  selector: 'app-root',
  templateUrl: 'app.component.html',
  styleUrls: ['app.component.scss'],
  standalone: false,
})
export class AppComponent {
  constructor() {
    this.initializeApp();
  }

  initializeApp() {
    // Hide splash screen after app is initialized
    setTimeout(() => {
      document.body.classList.add('app-ready');
    }, 2000); // 2s delay to match progress bar animation
  }
}
