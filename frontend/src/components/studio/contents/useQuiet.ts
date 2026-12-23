import { useCallback, useEffect, useState } from 'react';
import type { SheetData, SheetState } from '../../../types/sheet';

const QUIET_MS = 120;

/**
 * The state a moment after the last letter: a column of 960 questions need not be counted again on every key. A block
 * put in or taken out shows at once, and `now` asks for the present state (a row has just been dropped).
 */
export function useQuiet(data: SheetData): { state: SheetState; now: () => void } {
  const [state, setState] = useState(data.get);
  const now = useCallback(() => setState(data.get()), [data]);
  useEffect(() => {
    let timer = 0;
    let blocks = data.get().doc.blocks.length;
    const off = data.subscribe(() => {
      window.clearTimeout(timer);
      const count = data.get().doc.blocks.length;
      if (count === blocks) timer = window.setTimeout(now, QUIET_MS);
      else {
        blocks = count;
        now();
      }
    });
    now();
    return () => {
      window.clearTimeout(timer);
      off();
    };
  }, [data, now]);
  return { state, now };
}
