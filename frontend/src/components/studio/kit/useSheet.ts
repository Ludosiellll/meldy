import { useCallback, useRef, useSyncExternalStore } from 'react';
import { SHEET_WIDTHS, sheetSize, type SheetSize } from '../../../types/sheet';

/** SheetData, Place and SheetPictures are such stores: their state lives outside React, a key redraws one question. */
export interface Store<State> {
  get: () => State;
  subscribe: (heard: () => void) => () => void;
}

/**
 * What a component needs of a store, and nothing more: it is drawn again only when its own answer changes. `select`
 * returns a piece of the state or a primitive, never a fresh object.
 */
export function useSheet<State, Picked>(store: Store<State>, select: (state: State) => Picked): Picked {
  const now = useRef(select);
  now.current = select;
  const read = useCallback(() => now.current(store.get()), [store]);
  return useSyncExternalStore(store.subscribe, read, read);
}

const EDGES = Object.values(SHEET_WIDTHS).map((width) => `(min-width: ${width}px)`);
let size: SheetSize = sheetSize(SHEET_WIDTHS.wide);
/** The same object while the window stays between the same two edges: a component may keep it. */
function readSize(): SheetSize {
  const next = sheetSize(window.innerWidth);
  if ((Object.keys(next) as Array<keyof SheetSize>).some((key) => next[key] !== size[key])) size = next;
  return size;
}
function onSize(heard: () => void): () => void {
  if (typeof window.matchMedia !== 'function') return () => {};
  const edges = EDGES.map((edge) => window.matchMedia(edge));
  for (const edge of edges) edge.addEventListener('change', heard);
  return () => { for (const edge of edges) edge.removeEventListener('change', heard); };
}
/** Phone or wide, by the window (types/sheet.ts SHEET_WIDTHS). */
export const useSheetSize = (): SheetSize => useSyncExternalStore(onSize, readSize, readSize);
