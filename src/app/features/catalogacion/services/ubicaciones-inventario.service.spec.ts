import { TestBed } from '@angular/core/testing';
import { Api } from '../../../core/api/api';
import { getBookLocations } from '../../../core/api/fn/libros/get-book-locations';
import {
  UbicacionesInventarioService,
  claveUbicacion,
  etiquetaUbicacion,
} from './ubicaciones-inventario.service';

describe('UbicacionesInventarioService', () => {
  const invoke = vi.fn();
  let store: Map<string, string>;

  const crear = (): UbicacionesInventarioService => {
    TestBed.configureTestingModule({ providers: [{ provide: Api, useValue: { invoke } }] });
    return TestBed.inject(UbicacionesInventarioService);
  };

  beforeEach(() => {
    store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value),
      removeItem: (key: string) => store.delete(key),
    });
    invoke.mockReset();
    invoke.mockResolvedValue({
      pasillos: [' Pasillo A ', 'Pasillo B', ''],
      estantes: ['Estante 1', 'Estante 2'],
      estantesPorPasillo: { 'Pasillo A': ['Estante 2'] },
      niveles: ['Nivel 1'],
      ubicaciones: [
        { pasillo: 'Pasillo B', estante: 'Estante 1', nivelRepisa: null, totalEjemplares: 2 },
        { pasillo: 'Pasillo A', estante: 'Estante 2', nivelRepisa: ' ', totalEjemplares: 9 },
      ],
    });
  });

  afterEach(() => vi.unstubAllGlobals());

  it('consulta el catálogo una sola vez salvo que se fuerce, y lo normaliza', async () => {
    const servicio = crear();
    await Promise.all([servicio.cargar(), servicio.cargar()]);
    expect(invoke).toHaveBeenCalledTimes(1);
    expect(invoke).toHaveBeenCalledWith(getBookLocations);

    expect(servicio.pasillos()).toEqual(['Pasillo A', 'Pasillo B']);
    expect(servicio.combinaciones().map(etiquetaUbicacion)).toEqual([
      'Pasillo A · Estante 2',
      'Pasillo B · Estante 1',
    ]);
    expect(servicio.estantesDe('pasillo a')).toEqual(['Estante 2']);
    expect(servicio.estantesDe('Pasillo Nuevo')).toEqual(['Estante 1', 'Estante 2']);

    await servicio.cargar(true);
    expect(invoke).toHaveBeenCalledTimes(2);
  });

  it('expone el error y permite reintentar si la consulta falla', async () => {
    invoke.mockRejectedValueOnce(new Error('caído'));
    const servicio = crear();
    await servicio.cargar();
    expect(servicio.error()).not.toBeNull();
    expect(servicio.pasillos()).toEqual([]);

    await servicio.cargar();
    expect(invoke).toHaveBeenCalledTimes(2);
    expect(servicio.error()).toBeNull();
  });

  it('recuerda las ubicaciones recientes sin duplicados, máximo 6, y las persiste', () => {
    const servicio = crear();
    servicio.registrarUso([
      { pasillo: 'A', estante: '1' },
      { pasillo: 'a ', estante: '1', nivelRepisa: '' },
      { pasillo: '', estante: 'sin pasillo' },
    ]);
    expect(servicio.recientes()).toEqual([{ pasillo: 'A', estante: '1' }]);

    for (let i = 2; i <= 8; i++) {
      servicio.registrarUso([{ pasillo: `P${i}`, estante: 'E' }]);
    }
    expect(servicio.recientes()).toHaveLength(6);
    expect(servicio.recientes()[0]).toEqual({ pasillo: 'P8', estante: 'E' });

    TestBed.resetTestingModule();
    const recargado = crear();
    expect(recargado.recientes().map(claveUbicacion)).toEqual(
      servicio.recientes().map(claveUbicacion),
    );
  });
});
