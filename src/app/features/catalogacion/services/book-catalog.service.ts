import { Injectable, signal } from '@angular/core';
import {
  EjemplarInduccionDTO,
  LibroMetadatosDTO,
  RegistroMaterialCompletoPayload,
} from '../models/libro.model';

const DRAFT_STORAGE_KEY = 'bibliotk_alta_material_draft';
const REGISTERED_BOOKS_KEY = 'bibliotk_registered_materials';

@Injectable({ providedIn: 'root' })
export class BookCatalogService {
  // Estado local para libros registrados recientemente en la sesión
  public readonly registeredMaterials = signal<RegistroMaterialCompletoPayload[]>(
    this.loadRegisteredFromStorage(),
  );

  /**
   * Genera un código de inventario único interno
   */
  public generateInventoryCode(): string {
    const randomSuffix = Math.floor(1000 + Math.random() * 9000);
    const currentYear = new Date().getFullYear();
    return `INV-${currentYear}-${randomSuffix}`;
  }

  /**
   * Genera una sugerencia de Signatura Topográfica (Dewey / Cutter)
   */
  public generateSuggestedSignatura(
    deweyCode: string,
    primaryAuthor: string,
    title: string,
  ): string {
    const authorUpper = primaryAuthor.trim().toUpperCase() || 'AUT';
    const authorCutter = authorUpper.substring(0, 3);
    const titleFirstChar = (title.trim().toUpperCase() || 'A').charAt(0);
    const currentYear = new Date().getFullYear();

    return `${deweyCode || '000'} ${authorCutter}.${titleFirstChar} ${currentYear}`;
  }

  /**
   * Guarda borrador en localStorage
   */
  public saveDraft(draftData: {
    libro: Partial<LibroMetadatosDTO>;
    ejemplar: Partial<EjemplarInduccionDTO>;
    isbnInput: string;
    isManualMode: boolean;
  }): boolean {
    try {
      localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(draftData));
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Carga borrador existente
   */
  public loadDraft(): {
    libro: Partial<LibroMetadatosDTO>;
    ejemplar: Partial<EjemplarInduccionDTO>;
    isbnInput: string;
    isManualMode: boolean;
  } | null {
    try {
      const stored = localStorage.getItem(DRAFT_STORAGE_KEY);
      if (!stored) return null;
      return JSON.parse(stored);
    } catch {
      return null;
    }
  }

  /**
   * Limpia borrador
   */
  public clearDraft(): void {
    localStorage.removeItem(DRAFT_STORAGE_KEY);
  }

  /**
   * Registra un nuevo material bibliográfico completo y su primer ejemplar
   */
  public registerMaterial(
    libro: LibroMetadatosDTO,
    ejemplar: EjemplarInduccionDTO,
  ): RegistroMaterialCompletoPayload {
    const libroId = libro.id || this.generateUUID();
    const ejemplarId = ejemplar.id || this.generateUUID();

    const record: RegistroMaterialCompletoPayload = {
      libro: { ...libro, id: libroId },
      ejemplar: { ...ejemplar, id: ejemplarId, libroId },
      guardadoEnServidor: true,
      fechaRegistro: new Date().toISOString(),
    };

    const currentList = this.registeredMaterials();
    const updatedList = [record, ...currentList];
    this.registeredMaterials.set(updatedList);

    try {
      localStorage.setItem(REGISTERED_BOOKS_KEY, JSON.stringify(updatedList.slice(0, 50)));
      this.clearDraft();
    } catch (e) {
      console.warn('No se pudo persistir el registro en localStorage:', e);
    }

    return record;
  }

  private loadRegisteredFromStorage(): RegistroMaterialCompletoPayload[] {
    try {
      const data = localStorage.getItem(REGISTERED_BOOKS_KEY);
      return data ? JSON.parse(data) : [];
    } catch {
      return [];
    }
  }

  private generateUUID(): string {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) {
      return crypto.randomUUID();
    }
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
      const r = (Math.random() * 16) | 0;
      const v = c === 'x' ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    });
  }
}
