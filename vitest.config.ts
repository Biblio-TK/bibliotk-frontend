import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [
    {
      name: 'headless-jsdom-compat',
      config(config) {
        if (config.test?.browser) {
          config.test.browser.enabled = false;
        }
      },
    },
  ],
  test: {
    environment: 'jsdom',
  },
});
