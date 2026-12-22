// Keyboard and mouse input controller for Sluiceway Grand Prix.
// Supports Arrows/WASD steering & drive, Shift/Space drift, E/click item use,
// 1/2 sluice gate decisions, Tab Atlas, C Cup, H Help, P Pause, R Restart, M Mute,
// plus optional pointer-drag steering on the road surface.

import { VIEWPORT } from './config-palette-physics.js';
import { clamp } from './rng-seeded-deterministic.js';

export function createInputController(canvas, onAction) {
  const keys = new Set();
  let dragActive = false;
  let dragSteer = 0;
  let dragStartX = 0;
  let pointerMoved = false;
  let lastClickTargets = [];

  function setHitTargets(targets) {
    lastClickTargets = targets || [];
  }

  function toLogicalCoords(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const scaleX = VIEWPORT.width / Math.max(1, rect.width);
    const scaleY = VIEWPORT.height / Math.max(1, rect.height);
    return {
      x: (clientX - rect.left) * scaleX,
      y: (clientY - rect.top) * scaleY,
    };
  }

  function findHitTarget(lx, ly) {
    for (let i = lastClickTargets.length - 1; i >= 0; i -= 1) {
      const t = lastClickTargets[i];
      if (lx >= t.x && lx <= t.x + t.w && ly >= t.y && ly <= t.y + t.h) {
        return t.id;
      }
    }
    return null;
  }

  function handleKeyDown(ev) {
    const code = ev.code;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab'].includes(code)) {
      ev.preventDefault();
    }
    const firstPress = !keys.has(code);
    keys.add(code);

    if (!firstPress) return;

    if (code === 'Digit1' || code === 'Numpad1') onAction('decision-1');
    else if (code === 'Digit2' || code === 'Numpad2') onAction('decision-2');
    else if (code === 'KeyE') onAction('use-item');
    else if (code === 'Tab') onAction('toggle-atlas');
    else if (code === 'KeyC') onAction('toggle-cup');
    else if (code === 'KeyH') onAction('toggle-help');
    else if (code === 'KeyP' || code === 'Escape') onAction('toggle-pause');
    else if (code === 'KeyR') onAction('restart-race');
    else if (code === 'KeyM') onAction('toggle-mute');
    else if (code === 'Enter') onAction('confirm-primary');
  }

  function handleKeyUp(ev) {
    keys.delete(ev.code);
  }

  function handlePointerDown(ev) {
    const pos = toLogicalCoords(ev.clientX, ev.clientY);
    onAction('audio-unlock');

    const hitId = findHitTarget(pos.x, pos.y);
    if (hitId) {
      onAction(hitId);
      return;
    }

    dragActive = true;
    dragStartX = pos.x;
    dragSteer = 0;
    pointerMoved = false;
  }

  function handlePointerMove(ev) {
    if (!dragActive) return;
    const pos = toLogicalCoords(ev.clientX, ev.clientY);
    const delta = pos.x - dragStartX;
    if (Math.abs(delta) > 10) pointerMoved = true;
    dragSteer = clamp(delta / 170, -1, 1);
  }

  function handlePointerUp() {
    if (dragActive && !pointerMoved) {
      // Quick road click triggers held item!
      onAction('use-item');
    }
    dragActive = false;
    dragSteer = 0;
    pointerMoved = false;
  }

  function handleBlur() {
    keys.clear();
    dragActive = false;
    dragSteer = 0;
  }

  if (typeof window !== 'undefined' && canvas) {
    window.addEventListener('keydown', handleKeyDown, { passive: false });
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleBlur);
    canvas.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
  }

  /** Sample continuous driving inputs for the current simulation tick. */
  function sampleDriveControls() {
    const left = keys.has('ArrowLeft') || keys.has('KeyA');
    const right = keys.has('ArrowRight') || keys.has('KeyD');
    const up = keys.has('ArrowUp') || keys.has('KeyW');
    const down = keys.has('ArrowDown') || keys.has('KeyS');
    const drift = keys.has('ShiftLeft') || keys.has('ShiftRight') || keys.has('Space');

    let steer = 0;
    if (left) steer -= 1;
    if (right) steer += 1;
    if (steer === 0 && dragActive) steer = dragSteer;

    // Gentle auto-throttle when pointer-dragging; otherwise explicit W/Up or S/Down.
    const throttle = up ? 1 : (dragActive && !down ? 0.92 : 0);
    const brake = down ? 1 : 0;

    return { throttle, brake, steer, drift };
  }

  return {
    setHitTargets,
    sampleDriveControls,
    destroy() {
      if (typeof window !== 'undefined' && canvas) {
        window.removeEventListener('keydown', handleKeyDown);
        window.removeEventListener('keyup', handleKeyUp);
        window.removeEventListener('blur', handleBlur);
        canvas.removeEventListener('pointerdown', handlePointerDown);
        window.removeEventListener('pointermove', handlePointerMove);
        window.removeEventListener('pointerup', handlePointerUp);
      }
    },
  };
}
