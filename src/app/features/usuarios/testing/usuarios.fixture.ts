import type { UsuarioConCredencialDto } from '../../../core/api/models/usuario-con-credencial-dto';

export function crearUsuario(
  cambios: Partial<UsuarioConCredencialDto> = {},
): UsuarioConCredencialDto {
  return {
    aceptoTerminos: true,
    apellidos: 'Méndez Ruiz',
    aprobadoPorId: null,
    carreraOArea: 'Ingeniería en Software',
    conMora: false,
    createdAt: '2026-11-29T15:00:00.000Z',
    credencialQr: null,
    diasPrestamo: 14,
    email: 'claudia@ejemplo.test',
    estado: 'PENDIENTE',
    fechaAprobacion: null,
    fechaConsentimientoDatos: null,
    fotografiaUrl: null,
    id: 'u-solicitud',
    limiteLibros: 3,
    matriculaOIdentificador: '20269001',
    montoMora: 0,
    motivoRechazoOSuspension: null,
    nombre: 'Claudia',
    rol: 'LECTOR',
    telefono: '8711234567',
    ultimoAcceso: null,
    updatedAt: '2026-11-29T15:00:00.000Z',
    ...cambios,
  };
}
