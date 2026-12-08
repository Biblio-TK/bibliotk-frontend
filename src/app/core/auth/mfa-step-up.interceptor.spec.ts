import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { MfaCanceladoError, esCancelacionMfa } from '../services/api-error.util';
import {
  MFA_PROOF_HEADER,
  mfaStepUpInterceptor,
  resolverAccionMfaStepUp,
} from './mfa-step-up.interceptor';
import { MfaStepUpService } from './mfa-step-up.service';

describe('mfaStepUpInterceptor', () => {
  let http: HttpClient;
  let httpMock: HttpTestingController;
  const solicitarPrueba = vi.fn();
  const notificarMfaNoConfigurado = vi.fn();

  beforeEach(() => {
    solicitarPrueba.mockReset();
    notificarMfaNoConfigurado.mockReset();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([mfaStepUpInterceptor])),
        provideHttpClientTesting(),
        {
          provide: MfaStepUpService,
          useValue: {
            solicitarPrueba,
            notificarMfaNoConfigurado,
          },
        },
      ],
    });

    http = TestBed.inject(HttpClient);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it.each([
    ['PATCH', '/api/multas/m-1/condonar', 'MULTA_CONDONAR', 'm-1'],
    ['PATCH', '/api/multas/m-2/pagar-efectivo', 'MULTA_PAGO_EFECTIVO', 'm-2'],
    ['POST', '/api/multas/sancion-material', 'MULTA_SANCION_MATERIAL', undefined],
    ['PATCH', '/api/multas/configuracion/MONTO_MULTA_DIARIA', 'MULTA_CONFIG', 'MONTO_MULTA_DIARIA'],
    ['PATCH', '/api/libros/ejemplares/ej-3/estado', 'EJEMPLAR_ESTADO', 'ej-3'],
    ['DELETE', '/api/libros/lib-4', 'LIBRO_BAJA', 'lib-4'],
    ['POST', '/api/usuarios/personal', 'PERSONAL_CREAR', undefined],
    ['PATCH', '/api/usuarios/personal/pers-5', 'PERSONAL_EDITAR', 'pers-5'],
    ['DELETE', '/api/usuarios/personal/pers-6', 'PERSONAL_BAJA', 'pers-6'],
    ['PATCH', '/api/usuarios/usr-7/dictaminar', 'USUARIO_DICTAMINAR', 'usr-7'],
    ['POST', '/api/usuarios/usr-8/credencial/regenerar', 'USUARIO_CREDENCIAL_REGENERAR', 'usr-8'],
    ['DELETE', '/api/usuarios/usr-9', 'USUARIO_BAJA', 'usr-9'],
    ['POST', '/api/auth/mfa/usuarios/usr-10/reset', 'MFA_RESET_USUARIO', 'usr-10'],
    ['POST', '/api/auth/mfa/codigos-respaldo/regenerar', 'MFA_CODIGOS_RESPALDO', undefined],
    ['POST', '/api/auth/sesiones/cerrar-otras', 'SESION_REVOCAR', undefined],
    ['DELETE', '/api/auth/sesiones/ses-11', 'SESION_REVOCAR', 'ses-11'],
    ['DELETE', '/api/usuarios/usr-12/sesiones', 'USUARIO_SESIONES_REVOCAR', 'usr-12'],
    ['PUT', '/api/auth/pregunta-seguridad', 'PREGUNTA_SEGURIDAD_CONFIGURAR', undefined],
  ])('mapea %s %s a %s (recursoId=%s)', (method, url, accionEsperada, recursoEsperado) => {
    const resultado = resolverAccionMfaStepUp(method, `https://bibliotk.test${url}?x=1`);
    expect(resultado).not.toBeNull();
    expect(resultado?.accion).toBe(accionEsperada);
    expect(resultado?.recursoId).toBe(recursoEsperado);
  });

  it('no mapea rutas de préstamos, devoluciones ni sincronización offline', () => {
    expect(resolverAccionMfaStepUp('POST', '/api/prestamos')).toBeNull();
    expect(resolverAccionMfaStepUp('PATCH', '/api/prestamos/p1/devolver')).toBeNull();
    expect(resolverAccionMfaStepUp('POST', '/api/sync-offline/batch')).toBeNull();
  });

  it('intercepta 403 MFA_REQUIRED, solicita X-MFA-Proof y reintenta la petición original', async () => {
    solicitarPrueba.mockResolvedValueOnce('proof-jwt-123');

    const promesa = firstValueFrom(
      http.patch('/api/multas/multa-42/condonar', { justificacionCondonacion: 'Motivo válido' }),
    );

    const req1 = httpMock.expectOne('/api/multas/multa-42/condonar');
    expect(req1.request.headers.has(MFA_PROOF_HEADER)).toBe(false);
    req1.flush(
      { statusCode: 403, code: 'MFA_REQUIRED', message: 'Se requiere MFA' },
      { status: 403, statusText: 'Forbidden' },
    );

    await Promise.resolve();
    expect(solicitarPrueba).toHaveBeenCalledWith('MULTA_CONDONAR', 'multa-42', 'Condonar multa');

    const req2 = httpMock.expectOne('/api/multas/multa-42/condonar');
    expect(req2.request.headers.get(MFA_PROOF_HEADER)).toBe('proof-jwt-123');
    req2.flush({ id: 'multa-42', estado: 'CONDONADA' });

    await expect(promesa).resolves.toEqual({ id: 'multa-42', estado: 'CONDONADA' });
  });

  it('evita bucles infinitos si el reintento con X-MFA-Proof vuelve a responder 403 MFA_REQUIRED', async () => {
    solicitarPrueba.mockResolvedValueOnce('proof-invalido');

    const promesa = firstValueFrom(http.delete('/api/libros/libro-1'));

    const req1 = httpMock.expectOne('/api/libros/libro-1');
    req1.flush(
      { statusCode: 403, code: 'MFA_REQUIRED', message: 'Falta prueba' },
      { status: 403, statusText: 'Forbidden' },
    );

    await Promise.resolve();
    const req2 = httpMock.expectOne('/api/libros/libro-1');
    expect(req2.request.headers.get(MFA_PROOF_HEADER)).toBe('proof-invalido');
    req2.flush(
      { statusCode: 403, code: 'MFA_REQUIRED', message: 'Prueba rechazada' },
      { status: 403, statusText: 'Forbidden' },
    );

    await expect(promesa).rejects.toMatchObject({ status: 403 });
    expect(solicitarPrueba).toHaveBeenCalledTimes(1);
  });

  it('deja pasar 403 sin code=MFA_REQUIRED y propaga MfaCanceladoError si el usuario cancela', async () => {
    const rbacPromise = firstValueFrom(http.delete('/api/usuarios/u1'));
    const rbacReq = httpMock.expectOne('/api/usuarios/u1');
    rbacReq.flush(
      { statusCode: 403, message: 'Forbidden resource' },
      { status: 403, statusText: 'Forbidden' },
    );
    await expect(rbacPromise).rejects.toMatchObject({ status: 403 });
    expect(solicitarPrueba).not.toHaveBeenCalled();

    solicitarPrueba.mockRejectedValueOnce(new MfaCanceladoError());
    const cancelPromise = firstValueFrom(
      http.patch('/api/libros/ejemplares/e-1/estado', { estado: 'BAJA' }),
    );
    const cancelReq = httpMock.expectOne('/api/libros/ejemplares/e-1/estado');
    cancelReq.flush(
      { statusCode: 403, code: 'MFA_REQUIRED', message: 'Se requiere MFA' },
      { status: 403, statusText: 'Forbidden' },
    );

    let err: unknown;
    try {
      await cancelPromise;
    } catch (e: unknown) {
      err = e;
    }
    expect(esCancelacionMfa(err)).toBe(true);
  });

  it('intercepta 403 MFA_NOT_CONFIGURED sin abrir el prompt TOTP ni reintentar la petición', async () => {
    const promesa = firstValueFrom(http.delete('/api/libros/libro-99'));

    const req = httpMock.expectOne('/api/libros/libro-99');
    req.flush(
      {
        statusCode: 403,
        code: 'MFA_NOT_CONFIGURED',
        message: 'Debes configurar MFA antes de realizar esta acción sensible.',
      },
      { status: 403, statusText: 'Forbidden' },
    );

    await expect(promesa).rejects.toMatchObject({ status: 403 });
    expect(solicitarPrueba).not.toHaveBeenCalled();
    expect(notificarMfaNoConfigurado).toHaveBeenCalledWith({
      accion: 'LIBRO_BAJA',
      recursoId: 'libro-99',
      etiquetaAmigable: 'Dar de baja libro del catálogo',
    });
  });
});
