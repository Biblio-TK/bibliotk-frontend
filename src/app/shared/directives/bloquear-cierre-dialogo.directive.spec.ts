import { Component, signal, viewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Dialog, DialogModule } from 'primeng/dialog';
import { BloquearCierreDialogoDirective } from './bloquear-cierre-dialogo.directive';

@Component({
  standalone: true,
  imports: [DialogModule, BloquearCierreDialogoDirective],
  template: `
    <p-dialog
      [(visible)]="visible"
      [modal]="true"
      [dismissableMask]="true"
      [appBloquearCierre]="guardando()"
      header="Prueba"
    >
      Contenido
    </p-dialog>
  `,
})
class AnfitrionComponent {
  readonly visible = signal(true);
  readonly guardando = signal(false);
  readonly dialogo = viewChild.required(Dialog);
}

describe('BloquearCierreDialogoDirective', () => {
  function crear(): AnfitrionComponent {
    const fixture = TestBed.createComponent(AnfitrionComponent);
    fixture.detectChanges();
    return fixture.componentInstance;
  }

  afterEach(() => TestBed.resetTestingModule());

  it('permite cerrar el diálogo cuando no hay una operación en curso', () => {
    const anfitrion = crear();

    anfitrion.dialogo().close(new Event('mousedown'));

    expect(anfitrion.visible()).toBe(false);
  });

  it('ignora cualquier cierre mientras hay una operación en curso', () => {
    const anfitrion = crear();
    anfitrion.guardando.set(true);
    TestBed.tick();

    const evento = new Event('mousedown', { cancelable: true });
    anfitrion.dialogo().close(evento);

    expect(anfitrion.visible()).toBe(true);
    expect(evento.defaultPrevented).toBe(true);
  });

  it('vuelve a permitir el cierre al terminar la operación', () => {
    const anfitrion = crear();
    anfitrion.guardando.set(true);
    TestBed.tick();
    anfitrion.dialogo().close(new Event('mousedown'));
    anfitrion.guardando.set(false);
    TestBed.tick();

    anfitrion.dialogo().close(new Event('mousedown'));

    expect(anfitrion.visible()).toBe(false);
  });
});
