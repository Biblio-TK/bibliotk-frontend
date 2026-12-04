import { InjectionToken } from '@angular/core';
import { toDataURL } from 'qrcode';

export type QrDataUrlGenerator = (
  text: string,
  options?: { width?: number; margin?: number },
) => Promise<string>;

export const MFA_QR_GENERATOR = new InjectionToken<QrDataUrlGenerator>('MFA_QR_GENERATOR', {
  providedIn: 'root',
  factory: () => (text, options) => toDataURL(text, options),
});
