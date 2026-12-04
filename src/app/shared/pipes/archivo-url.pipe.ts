import { Pipe, type PipeTransform } from '@angular/core';
import { resolverUrlArchivo } from '../utils/archivo-url';

/** Resuelve en plantillas las rutas `/uploads/...` del backend. Ver `resolverUrlArchivo`. */
@Pipe({ name: 'archivoUrl', standalone: true })
export class ArchivoUrlPipe implements PipeTransform {
  transform(url: string | null | undefined): string {
    return resolverUrlArchivo(url) ?? '';
  }
}
