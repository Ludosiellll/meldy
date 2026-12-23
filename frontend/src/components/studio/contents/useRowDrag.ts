import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';

/** A mouse drags after this many pixels: less is a press. */
const SLOP = 6;
/** A finger scrolls the list; one that rests this long takes the row. */
const HOLD_MS = 350;
/** Near an edge the list goes on by itself. */
const EDGE = 44;
const STEP = 9;

export interface RowDrag {
  /** The row in the hand. */
  id: string;
  /** It would stand before the row of this index. */
  gap: number;
}

/**
 * A row of the contents taken by the mouse or by a resting finger and put between two others. The list scrolls under
 * it at its edges. The press that ends a drag opens nothing (`wasDrag`).
 */
export function useRowDrag({ list, row, count, onDrop }: { list: { current: HTMLElement | null }; row: number; count: number; onDrop: (id: string, gap: number) => void }) {
  const [drag, setDrag] = useState<RowDrag | null>(null);
  const live = useRef({ row, count, onDrop });
  live.current = { row, count, onDrop };
  const dragged = useRef(false);
  const stop = useRef<() => void>(() => {});
  useEffect(() => () => stop.current(), []);

  const grab = useCallback((id: string, event: ReactPointerEvent) => {
    const box = list.current;
    if (!box || event.button !== 0 || !event.isPrimary) return;
    stop.current();
    dragged.current = false;
    const finger = event.pointerType !== 'mouse';
    const from = { x: event.clientX, y: event.clientY };
    let y = event.clientY;
    let now: RowDrag | null = null;
    let frame = 0;
    let timer = 0;
    const gapAt = () => Math.max(0, Math.min(live.current.count, Math.round((y - box.getBoundingClientRect().top + box.scrollTop) / live.current.row)));
    const place = () => {
      const gap = gapAt();
      if (!now || now.gap !== gap) setDrag((now = { id, gap }));
    };
    const roll = () => {
      const { top, bottom } = box.getBoundingClientRect();
      // Only on the way to that edge: a row taken there must not run away from the hand.
      const by = y < Math.min(top + EDGE, from.y) ? -STEP : y > Math.max(bottom - EDGE, from.y) ? STEP : 0;
      if (by) {
        box.scrollTop += by;
        place();
      }
      frame = window.requestAnimationFrame(roll);
    };
    const start = () => {
      dragged.current = true;
      place();
      frame = window.requestAnimationFrame(roll);
    };
    const move = (next: PointerEvent) => {
      y = next.clientY;
      if (now) place();
      else if (Math.hypot(next.clientX - from.x, y - from.y) > SLOP) {
        if (finger) end();
        else start();
      }
    };
    // While the row is in the hand the finger moves it, not the list.
    const hold = (next: TouchEvent) => { if (now) next.preventDefault(); };
    const key = (next: KeyboardEvent) => {
      if (next.key !== 'Escape' || !now) return;
      next.stopPropagation();
      end();
    };
    const drop = () => {
      const last = now;
      end();
      if (last) live.current.onDrop(last.id, last.gap);
      // The click of this very press comes before any timer; the next one is a press again.
      window.setTimeout(() => { dragged.current = false; });
    };
    const end = () => {
      window.clearTimeout(timer);
      window.cancelAnimationFrame(frame);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', drop);
      window.removeEventListener('pointercancel', end);
      window.removeEventListener('keydown', key, true);
      box.removeEventListener('touchmove', hold);
      stop.current = () => {};
      now = null;
      setDrag(null);
    };
    stop.current = end;
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', drop);
    window.addEventListener('pointercancel', end);
    window.addEventListener('keydown', key, true);
    box.addEventListener('touchmove', hold, { passive: false });
    if (finger) timer = window.setTimeout(start, HOLD_MS);
  }, [list]);

  /** Asked by the click that follows: was it the end of a drag? */
  const wasDrag = useCallback(() => dragged.current, []);
  return { drag, grab, wasDrag };
}
