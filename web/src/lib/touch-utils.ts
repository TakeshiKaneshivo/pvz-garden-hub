const OVERLAY_EVENTS = [
  'keydown',
  'keyup',
  'keypress',
  'pointerdown',
  'pointerup',
  'touchstart',
  'touchend',
] as const;

/**
 * Prevents SDL3's window/document event listeners from capturing clicks, taps,
 * or keyboard typing intended for overlay toolbars and modal dialogs.
 */
export function stopOverlayPropagation(el: HTMLElement | null): () => void {
  if (!el) return () => {};
  const handler = (e: Event) => {
    e.stopPropagation();
  };
  for (const evt of OVERLAY_EVENTS) {
    el.addEventListener(evt, handler);
  }
  return () => {
    for (const evt of OVERLAY_EVENTS) {
      el.removeEventListener(evt, handler);
    }
  };
}

/**
 * Ensures tap-activation on iOS Safari even when WebKit suppresses compatibility
 * click events over/near a touch-action:none canvas.
 */
export function enableButtonTaps(root: HTMLElement | null): () => void {
  if (!root) return () => {};
  let tap: { button: HTMLElement; id: number; x: number; y: number } | null = null;

  const onTouchStart = (event: TouchEvent) => {
    const finger = event.changedTouches[0];
    const target = event.target as HTMLElement | null;
    const button = target?.closest('button, a') as HTMLElement | null;
    tap =
      event.touches.length === 1 && button
        ? { button, id: finger.identifier, x: finger.clientX, y: finger.clientY }
        : null;
    if (tap) event.stopPropagation();
  };

  const onTouchMove = (event: TouchEvent) => {
    if (!tap) return;
    const finger = event.touches[0];
    if (
      event.touches.length !== 1 ||
      Math.hypot(finger.clientX - tap.x, finger.clientY - tap.y) > 12
    ) {
      tap = null;
    }
  };

  const onTouchCancel = () => {
    tap = null;
  };

  const onTouchEnd = (event: TouchEvent) => {
    const current = tap;
    tap = null;
    const finger = event.changedTouches[0];
    if (
      !current ||
      !event.cancelable ||
      !finger ||
      finger.identifier !== current.id ||
      !current.button.contains(document.elementFromPoint(finger.clientX, finger.clientY))
    ) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    current.button.click();
  };

  root.addEventListener('touchstart', onTouchStart, { passive: true });
  root.addEventListener('touchmove', onTouchMove, { passive: true });
  root.addEventListener('touchcancel', onTouchCancel);
  root.addEventListener('touchend', onTouchEnd, { passive: false });

  return () => {
    root.removeEventListener('touchstart', onTouchStart);
    root.removeEventListener('touchmove', onTouchMove);
    root.removeEventListener('touchcancel', onTouchCancel);
    root.removeEventListener('touchend', onTouchEnd);
  };
}

/**
 * Mobile touch right-click equivalent: drops any held seed packet, shovel,
 * or Cob Cannon reticle by dispatching synthetic right-click + Escape to #canvas.
 */
export function dispatchCancelRightClick(canvas: HTMLCanvasElement | null): void {
  if (!canvas) return;
  const rect = canvas.getBoundingClientRect();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;

  if (typeof PointerEvent !== 'undefined') {
    canvas.dispatchEvent(
      new PointerEvent('pointerdown', {
        bubbles: true,
        cancelable: true,
        clientX: cx,
        clientY: cy,
        button: 2,
        buttons: 2,
        pointerId: 1,
        pointerType: 'mouse',
      })
    );
    canvas.dispatchEvent(
      new PointerEvent('pointerup', {
        bubbles: true,
        cancelable: true,
        clientX: cx,
        clientY: cy,
        button: 2,
        buttons: 0,
        pointerId: 1,
        pointerType: 'mouse',
      })
    );
  }

  canvas.dispatchEvent(
    new MouseEvent('mousedown', {
      bubbles: true,
      cancelable: true,
      clientX: cx,
      clientY: cy,
      button: 2,
      buttons: 2,
    })
  );
  canvas.dispatchEvent(
    new MouseEvent('mouseup', {
      bubbles: true,
      cancelable: true,
      clientX: cx,
      clientY: cy,
      button: 2,
      buttons: 0,
    })
  );

  const escDown = new KeyboardEvent('keydown', {
    key: 'Escape',
    code: 'Escape',
    keyCode: 27,
    which: 27,
    bubbles: true,
    cancelable: true,
  });
  const escUp = new KeyboardEvent('keyup', {
    key: 'Escape',
    code: 'Escape',
    keyCode: 27,
    which: 27,
    bubbles: true,
    cancelable: true,
  });
  window.dispatchEvent(escDown);
  window.dispatchEvent(escUp);
  canvas.focus({ preventScroll: true });
}
