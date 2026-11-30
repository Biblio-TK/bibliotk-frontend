import { codificarTicket, folioDe, leerTicket } from './ticket-autoprestamo';

describe('ticket de autopréstamo', () => {
  const ids = ['3f9a21c0-1111-4a2b-8c3d-000000000001', '7b2e44d1-2222-4a2b-8c3d-000000000002'];

  it('codifica y lee los folios del QR', () => {
    const texto = codificarTicket(ids);

    expect(texto).toBe(`BIBLIOTK-AP:${ids.join(',')}`);
    expect(leerTicket(texto)).toEqual(ids);
    expect(leerTicket(`  ${texto}\n`)).toEqual(ids);
  });

  it.each(['QR-BIBLIOTK-20260001', 'BIBLIOTK-AP:', 'BIBLIOTK-AP:no-es-uuid', 'https://x.test'])(
    'rechaza un texto ajeno: %s',
    (texto) => {
      expect(leerTicket(texto)).toBeNull();
    },
  );

  it('arma el folio con el primer préstamo', () => {
    expect(folioDe(ids)).toBe('AP-3F9A21C0');
  });
});
