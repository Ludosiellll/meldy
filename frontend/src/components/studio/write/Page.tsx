import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import type { PageProps, Place } from '../../../types/sheet';
import { sheetWords } from '../copySheet';
import { useSheet } from '../kit/useSheet';
import { createActs } from './acts';
import { Blocks } from './Blocks';
import { dragBlock, dragLine } from './drag';
import { End, Full } from './End';
import { dragFile, dragFileOut, dropFile, keepCaret, pasteOnSheet, pressSheet } from './hand';
import { Head } from './Head';
import { sheetKey } from './keys';
import { Menus } from './Menus';
import { RoomContext, useRoom, type MenuAsk, type Room } from './room';
import { StartTiles } from './StartTiles';
import { blockNode, bringIn, bringLine, linesOf } from './view';
import './write.css';

/** The question that was open when the person went to another tab: the way back opens it again. */
const LEFT = new WeakMap<Place, string | null>();

/** «Вопросы»: the sheet the test is written on. */
export default function Page({ data, place, tools, pictures, size }: PageProps) {
  const exam = useSheet(data, (state) => state.exam);
  const empty = useSheet(data, (state) => state.doc.blocks.length === 0);
  const page = useSheet(place, (state) => state.page);
  const scroller = useRef<HTMLDivElement>(null);
  const showMenu = useRef<(ask: MenuAsk) => void>(() => undefined);
  const [hearMenu] = useState(() => (open: (ask: MenuAsk) => void) => { showMenu.current = open; });
  // The frame may make its tools anew at every render; the sheet need not be drawn again for that.
  const given = useRef(tools);
  given.current = tools;
  const room = useMemo<Room>(() => ({
    data, place, pictures, size, exam, words: sheetWords(exam), acts: createActs(data, place), menu: (ask) => showMenu.current(ask),
    tools: { openPaste: (text) => given.current.openPaste(text), openExamples: (anchor) => given.current.openExamples(anchor), openLecture: () => given.current.openLecture() },
  }), [data, place, pictures, size, exam]);

  // Back from another tab: the same question, the same scroll. A new test starts with its name.
  useLayoutEffect(() => {
    const box = scroller.current!;
    const { caret, open, scroll } = place.get();
    if (!caret && !open) box.scrollTop = scroll;
    const left = LEFT.get(place);
    if (left && !open && !caret && data.get().doc.blocks.some((block) => block.id === left)) place.open(left);
    else if (!caret && !size.phone && !data.get().doc.title && data.get().doc.blocks.length === 0) box.querySelector<HTMLElement>('[data-f="title"]')?.focus();
    let last = place.get().open;
    return place.subscribe(() => {
      const now = place.get();
      if (now.tab === 'write') last = now.open;
      else LEFT.set(place, last);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the sheet appears
  }, [data, place]);
  const shownPage = useRef(page);
  useLayoutEffect(() => {
    if (shownPage.current !== page && !place.get().caret) scroller.current!.scrollTop = 0;
    shownPage.current = page;
  }, [page, place]);

  // The scroll is told when it rests, with the question that was read last; an open one stays the one looked at.
  const resting = useRef(0);
  const onScroll = () => {
    window.clearTimeout(resting.current);
    resting.current = window.setTimeout(() => {
      const box = scroller.current;
      if (!box) return;
      const line = box.getBoundingClientRect().top + 120;
      const read = place.get().open ? null : [...box.querySelectorAll<HTMLElement>('[data-id]')].find((node) => node.getBoundingClientRect().bottom > line);
      place.scrolled(box.scrollTop, read?.dataset.id ?? null);
    }, 120);
  };

  useEffect(() => {
    // Heard at the document: ready questions are pasted on the sheet before anything in it is chosen.
    const paste = (event: ClipboardEvent) => {
      const at = event.target as Node | null;
      if (!event.defaultPrevented && (scroller.current?.contains(at) || at === document.body) && !document.querySelector('[role="dialog"], [role="menu"]')) pasteOnSheet(event, room);
    };
    document.addEventListener('paste', paste);
    return () => document.removeEventListener('paste', paste);
  }, [room]);
  useEffect(() => {
    // A phone's keyboard came up over the line that is written.
    const view = window.visualViewport;
    if (!size.phone || !view) return undefined;
    const lift = () => { const line = document.activeElement; if (line instanceof HTMLTextAreaElement && scroller.current?.contains(line)) bringLine(line, true); };
    view.addEventListener('resize', lift);
    return () => view.removeEventListener('resize', lift);
  }, [size.phone]);

  return (
    <RoomContext.Provider value={room}>
      <div
        ref={scroller} className="kw-page" data-scroller="" data-phone={size.phone || undefined}
        onScroll={onScroll} onMouseDown={keepCaret} onClick={(event) => pressSheet(event, room)} onKeyDown={(event) => sheetKey(event, room)}
        onPointerDown={(event) => {
          const target = event.target as Element;
          const [block, line] = [target.closest<HTMLElement>('[data-drag]'), target.closest<HTMLElement>('[data-grab]')];
          // A finger scrolls: on a phone the order is changed in «Ещё» and by the arrows of a line.
          if (event.button || size.phone || !(block || line)) return;
          if (block) dragBlock(event, block.dataset.drag!, scroller.current!, room);
          else dragLine(event, target.closest<HTMLElement>('[data-id]')!.dataset.id!, Number(line!.dataset.grab), room);
        }}
        onBlur={(event) => { const id = event.target.dataset.f && event.target.closest<HTMLElement>('[data-id]')?.dataset.id; if (id) data.leaveField(id); }}
        onDragOver={dragFile} onDragLeave={dragFileOut} onDrop={(event) => dropFile(event, room)}
      >
        <div className="kw-sheet">
          <Head />
          {empty ? <StartTiles /> : <><Blocks /><End /></>}
        </div>
        <Full />
        <Caret sheet={scroller} />
      </div>
      <Menus hear={hearMenu} />
    </RoomContext.Provider>
  );
}

/** Puts the caret where the last act asked for it, once what it goes into has been drawn. Last in the sheet for that. */
function Caret({ sheet }: { sheet: RefObject<HTMLElement> }) {
  const { place, size } = useRoom();
  const asked = useSheet(place, (state) => state.caret);
  useLayoutEffect(() => {
    const root = sheet.current;
    const caret = asked && root ? place.takeCaret() : null;
    if (!caret || !root) return;
    // The cover and the first page of a shown page stand in the head of the sheet.
    const node = blockNode(root, caret.id) ?? root.querySelector<HTMLElement>('.kw-head');
    if (!node) return;
    const line = caret.field === 'frame' ? null : (node.querySelector<HTMLTextAreaElement>(`textarea[data-f="${caret.field}"]`) ?? linesOf(node)[0] ?? null);
    (line ?? node).focus({ preventScroll: true });
    if (line) {
      const end = line.value.length;
      const at = typeof caret.at === 'number' ? Math.min(caret.at, end) : caret.at === 'start' ? 0 : end;
      line.setSelectionRange(caret.at === 'all' ? 0 : at, caret.at === 'all' ? end : at);
    }
    // What is asked about the question is read before it is written on.
    const hold = node.querySelector('[data-hold]');
    bringIn(node, hold ?? line, size.phone && !hold);
  }, [asked, place, sheet, size.phone]);
  return null;
}
