import { codificarTicket, leerTicket } from './ticket-autoprestamo';

describe('ticket de autopréstamo', () => {
  it('codifica y lee el folio de la solicitud en el QR', () => {
    const texto = codificarTicket('AP-A1B2C3D4');

    expect(texto).toBe('BIBLIOTK-AP:AP-A1B2C3D4');
    expect(leerTicket(texto)).toBe('AP-A1B2C3D4');
    expect(leerTicket(`  ${texto}\n`)).toBe('AP-A1B2C3D4');
  });

  it('acepta el folio escrito a mano sin importar mayúsculas', () => {
    expect(leerTicket(' ap-a1b2c3d4 ')).toBe('AP-A1B2C3D4');
  });

  it.each([
    'QR-BIBLIOTK-20260001',
    'BIBLIOTK-AP:',
    'BIBLIOTK-AP:3f9a21c0-1111-4a2b-8c3d-000000000001',
    'https://x.test',
    '20210482',
  ])('rechaza un texto que no es folio: %s', (texto) => {
    expect(leerTicket(texto)).toBeNull();
  });
});
