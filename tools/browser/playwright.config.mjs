import { defineConfig } from 'playwright/test';

export default defineConfig({
  testMatch: ['board.spec.mjs', 'activity-pilot.spec.mjs'],
  retries: 0,
  forbidOnly: true,
  workers: 1,
  timeout: 20_000,
  use: { browserName: 'chromium', serviceWorkers: 'block', reducedMotion: 'reduce' },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1280, height: 900 } } },
    { name: 'phone', use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } },
  ],
});
