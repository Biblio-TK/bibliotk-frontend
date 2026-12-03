import { ComponentFixture, TestBed } from '@angular/core/testing';
import { WebcamCoverModalComponent } from './webcam-cover-modal.component';

describe('WebcamCoverModalComponent: cierre', () => {
  let fixture: ComponentFixture<WebcamCoverModalComponent>;
  let cerrado: ReturnType<typeof vi.fn<() => void>>;

  const fondo = (): HTMLElement =>
    (fixture.nativeElement as HTMLElement).querySelector('[data-testid="modal-backdrop"]')!;

  beforeEach(async () => {
    fixture = TestBed.createComponent(WebcamCoverModalComponent);
    cerrado = vi.fn<() => void>();
    fixture.componentInstance.closed.subscribe(cerrado);
    fixture.detectChanges();
    await fixture.whenStable();
  });

  afterEach(() => fixture.destroy());

  it('se cierra al hacer clic en el fondo', () => {
    fondo().dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));

    expect(cerrado).toHaveBeenCalledTimes(1);
  });

  it('no se cierra al hacer clic dentro del cuadro', () => {
    const cuadro = fondo().firstElementChild as HTMLElement;
    cuadro.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));

    expect(cerrado).not.toHaveBeenCalled();
  });

  it('se cierra con la tecla Esc y apaga la cámara', () => {
    const pista = { stop: vi.fn() };
    (fixture.componentInstance as unknown as { mediaStream: unknown }).mediaStream = {
      getTracks: () => [pista],
    };

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));

    expect(cerrado).toHaveBeenCalledTimes(1);
    expect(pista.stop).toHaveBeenCalled();
  });
});
