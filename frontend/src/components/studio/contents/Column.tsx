import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import type { ContentsProps, ContentsRow, Place } from '../../../types/sheet';
import { pageRanges } from '../../../lib/studio/pages';
import { sheetPages } from '../../../lib/studio/sheetModel';
import { lackWords, sheetWords } from '../copySheet';
import { UiIcon } from '../icons';
import { useSheet } from '../kit/useSheet';
import { contentsRows, dropIndex, foldKey, foldOf, rowKey, rowsInView, unfinishedCount } from './rows';
import { LineRow, PageRow, type RowHands } from './Rows';
import { useQuiet } from './useQuiet';
import { useRowDrag } from './useRowDrag';

/** The height of a row: for a mouse, and for a finger. */
const ROW = 38;
const ROW_PHONE = 44;
/** Before the list is measured (and in a test, which has no heights at all). */
const LIST_HEIGHT = 600;

/** The folded pages outlive a visit to «Оформление». */
const FOLDED = new WeakMap<Place, ReadonlySet<string>>();
const NONE: ReadonlySet<string> = new Set();

/** `pressed`: the person has just asked for it, so the focus goes in. */
export function Column({ data, place, size, pressed, onClose }: ContentsProps & { pressed: boolean; onClose: () => void }) {
  const { state, now } = useQuiet(data);
  const { doc, questions, numbers, exam } = state;
  const here = useSheet(place, (at) => at.open ?? at.at);
  const page = useSheet(place, (at) => at.page);
  const words = sheetWords(exam).contents;

  // ─── what is in the list
  const [find, setFind] = useState('');
  const [only, setOnly] = useState(false);
  const [shut, setShut] = useState(() => FOLDED.get(place) ?? NONE);
  const unfinished = useMemo(() => unfinishedCount(questions), [questions]);
  const onlyThem = only && unfinished > 0;
  const picked = onlyThem || find.trim() !== '';
  const rows = useMemo(() => contentsRows({ doc, questions, numbers }, { find, unfinished: onlyThem, shut }), [doc, questions, numbers, find, onlyThem, shut]);
  const paged = useMemo(() => sheetPages(doc).paged, [doc]);
  const fold = (key: string, away: boolean) => {
    const next = new Set(shut);
    if (away) next.add(key);
    else next.delete(key);
    FOLDED.set(place, next);
    setShut(next);
  };

  // ─── which rows are drawn
  const high = size.phone ? ROW_PHONE : ROW;
  const list = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ first: 0, height: 0 });
  const look = useCallback(() => {
    const box = list.current;
    if (!box) return;
    const [first, height] = [Math.floor(box.scrollTop / high), box.clientHeight];
    // The same object while the same rows are in sight: a scroll of a few pixels draws nothing.
    setView((was) => (was.first === first && was.height === height ? was : { first, height }));
  }, [high]);
  useLayoutEffect(() => {
    look();
    if (typeof ResizeObserver === 'undefined' || !list.current) return undefined;
    const sized = new ResizeObserver(look);
    sized.observe(list.current);
    return () => sized.disconnect();
  }, [look]);
  const { from, to } = rowsInView(rows.length, view.first, Math.ceil((view.height || LIST_HEIGHT) / high));
  const scrollTo = (top: number) => {
    if (list.current) list.current.scrollTop = Math.max(0, top);
    look();
  };

  // ─── the list stands where the person is
  const present = (row: ContentsRow) => (row.kind === 'page' ? paged && row.page === page : row.id === here);
  const byHere = rows.findIndex((row) => row.kind !== 'page' && row.id === here);
  const currentAt = byHere >= 0 ? byHere : rows.findIndex(present);
  const seenAt = useRef(here);
  const follow = useRef(false);
  useLayoutEffect(() => { follow.current = true; }, [here, page, picked]);
  useLayoutEffect(() => {
    const box = list.current;
    if (!follow.current || !box || picked) return;
    // A question opened from elsewhere is shown even when its page was folded away: once it is unfolded, this comes again.
    const folded = here !== null && here !== seenAt.current ? foldOf(doc.blocks, here) : null;
    if (folded && shut.has(folded)) {
      fold(folded, false);
      return;
    }
    seenAt.current = here;
    follow.current = false;
    const [top, height] = [currentAt * high, box.clientHeight];
    if (currentAt >= 0 && (top < box.scrollTop || top + high > box.scrollTop + height)) scrollTo(top - (height - high) / 2);
  });
  const filter = (next: { find?: string; only?: boolean }) => {
    setFind(next.find ?? '');
    setOnly(next.only ?? false);
    scrollTo(0);
  };

  // ─── the focus
  const title = useRef<HTMLHeadingElement>(null);
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => {
    // On a phone the keyboard would cover the list, so the search waits to be touched.
    if (pressed) (size.phone ? title.current : field.current)?.focus({ preventScroll: true });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  /** The row the arrows are on, by rowKey: the one stop of the Tab key in the whole list. */
  const [arrow, setArrow] = useState<string | null>(null);
  const focusRow = useRef(false);
  const arrowAt = arrow === null ? -1 : rows.findIndex((row) => rowKey(row) === arrow);
  const stopAt = [arrowAt, currentAt].find((at) => at >= from && at < to) ?? from;
  useLayoutEffect(() => {
    if (!focusRow.current) return;
    focusRow.current = false;
    list.current?.querySelector<HTMLElement>('[data-stop]')?.focus({ preventScroll: true });
  });
  const goRow = (at: number, key = rowKey(rows[at])) => {
    const box = list.current;
    if (!box) return;
    if (at * high < box.scrollTop) scrollTo(at * high);
    else if ((at + 1) * high > box.scrollTop + box.clientHeight) scrollTo((at + 1) * high - box.clientHeight);
    focusRow.current = true;
    setArrow(key);
  };

  // ─── the acts
  /** Over the sheet the column makes way once something is chosen in it. */
  const makeWay = () => { if (!size.wide) place.contents(false); };
  const goTo = (id: string) => {
    place.goTo(id);
    makeWay();
  };
  const move = (id: string, gap: number): boolean => {
    const index = dropIndex(data.get().doc.blocks, rows, id, gap);
    if (index === null || !data.move(id, index)) return false;
    now();
    return true;
  };
  const { drag, grab, wasDrag } = useRowDrag({ list, row: high, count: rows.length, onDrop: move });
  const acts: RowHands = {
    open: (id) => { if (!wasDrag()) goTo(id); },
    grab: (id, event) => { if (!picked) grab(id, event); },
    fold: (at) => {
      const { blocks } = doc;
      const key = foldKey(blocks, pageRanges(blocks)[at].start);
      fold(key, !shut.has(key));
    },
    page: (at) => {
      if (paged) {
        place.page(at);
        makeWay();
        return;
      }
      // One long sheet: the page is a line on it, and before the first line stands its first part.
      const { blocks } = doc;
      const { start } = pageRanges(blocks)[at];
      const first = blocks[start].type === 'cover' ? blocks[start + 1] : blocks[start];
      if (first) goTo(first.id);
    },
    keys: (event: KeyboardEvent, key) => {
      const at = rows.findIndex((row) => rowKey(row) === key);
      const row = rows[at];
      if (!row) return;
      const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
      if (event.altKey && step) {
        event.preventDefault();
        // The gap below the next row, or above the one before.
        if (row.kind !== 'page' && !picked && move(row.id, step > 0 ? at + 2 : at - 1)) goRow(Math.max(0, Math.min(rows.length - 1, at + step)), key);
        return;
      }
      if (row.kind === 'page' && event.key === (row.shut ? 'ArrowRight' : 'ArrowLeft')) {
        event.preventDefault();
        acts.fold(row.page);
        return;
      }
      const next = step ? at + step : event.key === 'Home' ? 0 : event.key === 'End' ? rows.length - 1 : -1;
      if (next < 0 || next >= rows.length) return;
      event.preventDefault();
      goRow(next);
    },
  };
  const latest = useRef(acts);
  latest.current = acts;
  const hands = useMemo<RowHands>(() => ({
    open: (id) => latest.current.open(id), page: (at) => latest.current.page(at), fold: (at) => latest.current.fold(at),
    grab: (id, event) => latest.current.grab(id, event), keys: (event, key) => latest.current.keys(event, key),
  }), []);

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === 'Escape' && !size.wide) {
      event.preventDefault();
      event.stopPropagation();
      onClose();
    } else if (event.key === 'Tab' && size.phone) {
      // The whole screen is the list: the page under it is out of reach.
      const stops = [...event.currentTarget.querySelectorAll<HTMLElement>('button:not([tabindex="-1"]), input')];
      const edge = event.shiftKey ? stops[0] : stops[stops.length - 1];
      if (document.activeElement === edge || document.activeElement === title.current) {
        event.preventDefault();
        (event.shiftKey ? stops[stops.length - 1] : stops[0])?.focus();
      }
    }
  };

  return (
    <aside className="kc-side" data-over={!size.wide || undefined} data-phone={size.phone || undefined} role={size.phone ? 'dialog' : undefined} aria-modal={size.phone || undefined} aria-label={words.label} onKeyDown={onKeyDown}>
      <div className="kc-head">
        <h2 ref={title} tabIndex={-1}>{words.title}</h2>
        <button type="button" className="sh-icon" aria-label={words.close} title={words.close} onClick={onClose}><UiIcon name="close" /></button>
      </div>
      <input
        ref={field}
        className="kc-find"
        type="search"
        data-toc-find=""
        value={find}
        placeholder={words.find}
        aria-label={words.findLabel}
        autoComplete="off"
        enterKeyHint="go"
        onChange={(event) => filter({ find: event.target.value })}
        onKeyDown={(event) => {
          const first = rows.find((row) => row.kind === 'question');
          if (event.key === 'Enter' && picked && first?.kind === 'question') {
            event.preventDefault();
            goTo(first.id);
          } else if (event.key === 'ArrowDown' && rows.length > 0) {
            event.preventDefault();
            goRow(stopAt);
          } else if (event.key === 'Escape' && find) {
            event.stopPropagation();
            filter({});
          }
        }}
      />
      {unfinished > 0 ? (
        <button type="button" className="kc-only" aria-pressed={onlyThem} onClick={() => filter({ only: !onlyThem })}>{onlyThem ? words.all : words.unfinished(unfinished)}</button>
      ) : null}
      <div ref={list} className="kc-list" onScroll={look}>
        <p className="kc-none" role="status">{rows.length === 0 ? words.none : ''}</p>
        <ul className="kc-all" style={{ height: rows.length * high }}>
          {rows.slice(from, to).map((row, k) => {
            const at = from + k;
            const spot = { rowKey: rowKey(row), top: at * high, place: at + 1, of: rows.length, stop: at === stopAt, current: present(row), hands };
            return row.kind === 'page' ? (
              <PageRow key={spot.rowKey} {...spot} page={row.page} title={words.page(row.page + 1, row.title)} questions={row.questions} shut={row.shut} foldLabel={row.shut ? words.open : words.shut} />
            ) : (
              <LineRow key={spot.rowKey} {...spot} id={row.id} n={row.kind === 'question' ? row.n : null} words={row.words || words.noWords} lack={row.kind === 'question' && row.lack ? lackWords(row.lack, exam) : null} dim={drag?.id === row.id} />
            );
          })}
        </ul>
        {drag ? <i className="kc-gap" style={{ top: drag.gap * high }} aria-hidden="true" /> : null}
      </div>
    </aside>
  );
}
