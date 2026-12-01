import { appConfig } from './app.config';

describe('appConfig', () => {
  it('carga la configuración de la aplicación sin errores', () => {
    expect(appConfig).toBeTruthy();
  });

  it('expone un arreglo de providers no vacío', () => {
    expect(Array.isArray(appConfig.providers)).toBe(true);
    expect(appConfig.providers.length).toBeGreaterThan(0);
  });
});
