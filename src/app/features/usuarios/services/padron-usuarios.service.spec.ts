import { TestBed } from '@angular/core/testing';
import { Api } from '../../../core/api/api';
import { crearUsuario } from '../testing/usuarios.fixture';
import { PadronUsuariosService } from './padron-usuarios.service';

describe('PadronUsuariosService', () => {
  const invoke = vi.fn();
  let service: PadronUsuariosService;
  const pagina = (nombre: string) => ({
    data: [crearUsuario({ nombre })],
    meta: { page: 1, limit: 10, totalItems: 1, totalPages: 1 },
  });

  beforeEach(() => {
    invoke.mockReset();
    TestBed.configureTestingModule({ providers: [{ provide: Api, useValue: { invoke } }] });
    service = TestBed.inject(PadronUsuariosService);
  });

  it('descarta la respuesta de un filtro anterior', async () => {
    let responder: (valor: unknown) => void = () => undefined;
    invoke.mockReturnValueOnce(new Promise((resolve) => (responder = resolve)));
    const vieja = service.filtrarPorEstado('RECHAZADO');
    invoke.mockResolvedValueOnce(pagina('Activa'));
    await service.filtrarPorEstado('ACTIVO');

    responder(pagina('Rechazada'));
    await vieja;

    expect(service.usuarios().map((u) => u.nombre)).toEqual(['Activa']);
    expect(service.estado()).toBe('ACTIVO');
  });

  it('neutraliza fórmulas al exportar el CSV', async () => {
    invoke.mockResolvedValue({
      data: [
        crearUsuario({ nombre: '=HYPERLINK("http://x")', apellidos: '+SUMA(1)', email: '@a' }),
      ],
      meta: { page: 1, limit: 100, totalItems: 1, totalPages: 1 },
    });
    let contenido = '';
    const crear = vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
      void (blob as Blob).text().then((texto) => (contenido = texto));
      return 'blob:prueba';
    });
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);

    await service.exportarPadron();
    await new Promise((resolve) => setTimeout(resolve));

    expect(crear).toHaveBeenCalled();
    expect(contenido).toContain(`"'=HYPERLINK(""http://x"")`);
    expect(contenido).toContain(`'+SUMA(1)`);
    expect(contenido).toContain(`"'@a"`);
    expect(contenido).not.toMatch(/(^|,)"[=+@-]/m);
  });
});
