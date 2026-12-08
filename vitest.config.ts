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
    // Con cobertura v8 activa (npm run test:cov) y todos los workers en paralelo, algunas
    // pruebas de componentes pesados tardan 5–6 s en máquinas locales cargadas y superaban
    // el límite por defecto de 5 s de Vitest, aunque aisladas tardan ~2 s.
    testTimeout: 15_000,
  },
});
