/**
 * Where the person is in the constructor: the tab, the open question, the page, the scroll. Kept outside React (as the
 * canvas's own facts were, canvasStore.ts): opening a question redraws two of them. A question that is left tells the
 * data so — its empty lines go and what was written is sent — whatever took the person away.
 */
import type { Caret, Place, PlaceState, SheetData, SheetField } from '../../../types/sheet';
import { sheetPageOf, sheetPages } from '../../../lib/studio/sheetModel';

const START: PlaceState = { tab: 'write', open: null, at: null, page: 0, contents: null, scroll: 0, caret: null, flash: 0 };

export function createPlace(data: SheetData, initial: Partial<PlaceState> = {}): Place {
  let state: PlaceState = { ...START, ...initial };
  let { blocks } = data.get().doc;
  const listeners = new Set<() => void>();
  const set = (patch: Partial<PlaceState>) => {
    const left = state.open;
    state = { ...state, ...patch };
    for (const heard of [...listeners]) heard();
    // Last, so that whatever the data answers finds the person where they are now.
    if (left && state.open !== left) data.leave(left);
  };
  const caretAt = (id: string, field: SheetField | undefined, at: Caret['at']): Caret => ({ id, field: field ?? 'frame', at });
  const pageFor = (id: string) => (sheetPages(data.get().doc).paged ? sheetPageOf(data.get().doc, id) : 0);
  const goTo = (id: string, patch: Partial<PlaceState>) => set({ tab: 'write', open: id, at: id, page: pageFor(id), ...patch });

  // A question that has gone (deleted, undone, taken by another tab) is not open any more; a page may have gone with it.
  data.subscribe(() => {
    const { doc } = data.get();
    if (doc.blocks === blocks) return;
    blocks = doc.blocks;
    const gone = (id: string | null) => id !== null && !blocks.some((block) => block.id === id);
    const page = Math.min(state.page, sheetPages(doc).ranges.length - 1);
    if (gone(state.open) || gone(state.at) || page !== state.page) set({ page, open: gone(state.open) ? null : state.open, at: gone(state.at) ? null : state.at });
  });

  return {
    get: () => state,
    subscribe: (heard) => {
      listeners.add(heard);
      return () => listeners.delete(heard);
    },
    open: (id, field, at = 'end') => {
      if (id === null) {
        if (state.open !== null) set({ open: null, caret: null });
      } else set({ open: id, at: id, caret: caretAt(id, field, at) });
    },
    goTo: (id, field, at = 'end') => goTo(id, { caret: caretAt(id, field, at) }),
    ask: (id) => goTo(id, { caret: caretAt(id, undefined, 'end'), flash: state.flash + 1 }),
    tab: (tab) => {
      if (tab !== state.tab) set({ tab, open: null });
    },
    page: (page) => set({ page, open: null, scroll: 0, caret: null }),
    contents: (contents) => set({ contents }),
    scrolled: (scroll, at) => { state = { ...state, scroll, at: at ?? state.at }; },
    takeCaret: () => {
      const { caret } = state;
      if (caret) state = { ...state, caret: null };
      return caret;
    },
  };
}
