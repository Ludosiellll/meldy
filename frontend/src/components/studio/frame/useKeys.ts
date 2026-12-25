import { useEffect, useRef } from 'react';

interface Keys {
  save: () => void;
  undo: () => void;
  redo: () => void;
  /** A dialog or another screen is over the page: the page's keys rest. */
  busy: boolean;
  /** «Править текстом»: the steps back are the field's own. */
  typing: boolean;
}

/** Ctrl + S, Z, Shift + Z and Y on every tab, by the key and not its letter: the Russian layout has its own. */
export function useKeys(keys: Keys): void {
  const now = useRef(keys);
  now.current = keys;
  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
      const { busy, typing, save, undo, redo } = now.current;
      if (event.code === 'KeyS' && !event.shiftKey) {
        // The browser would offer to save the page as a file.
        event.preventDefault();
        if (!busy) save();
        return;
      }
      const act = event.code === 'KeyZ' ? (event.shiftKey ? redo : undo) : event.code === 'KeyY' && !event.shiftKey ? redo : null;
      if (!act || busy || typing) return;
      event.preventDefault();
      act();
    };
    window.addEventListener('keydown', press);
    return () => window.removeEventListener('keydown', press);
  }, []);
}
