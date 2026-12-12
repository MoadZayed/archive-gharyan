import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: './e2e', workers: 1, timeout: 60000,
  use: { baseURL: 'http://127.0.0.1:4179', browserName: 'chromium', channel: 'msedge', viewport: { width: 375, height: 812 }, reducedMotion: "reduce", isMobile: true, hasTouch: true, screenshot: 'only-on-failure', trace: 'retain-on-failure' },
  webServer: { command: 'node scripts/mobile-preview.mjs', url: 'http://127.0.0.1:4179', reuseExistingServer: false, timeout: 90000 },
});
