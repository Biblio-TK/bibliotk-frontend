export const environment = {
  production: true,
  apiUrl: 'http://localhost:3000',
  /**
   * Clave pública (site key) de Google reCAPTCHA v2 de producción. La define el despliegue
   * (bibliotk-infra#13). Vacía, el registro muestra que la verificación no está disponible.
   */
  recaptchaSiteKey: '',
};
