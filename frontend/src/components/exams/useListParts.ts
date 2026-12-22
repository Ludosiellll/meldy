import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import type { TicketLayout } from '../../api/exams';
import { addressParam, setAddressParams } from '../../lib/urlState';
import type { SheetPartView, SheetRowView } from './ExamSheet';
import { listParts, partLine, SHORT_LIST, type ListPart } from './listParts';

/** The parts opened or folded by hand, as ?part=2.3 keeps them («0»: all folded). */
const NONE_OPEN = '0';

/** The question a link leads to: /exams/:id#exam-q-<id>, or ?open=<id> (its «почему» opens too). */
function linkedQuestion(): string | null {
  const hash = /^#exam-q-(.+)$/.exec(window.location.hash);
  return hash ? decodeURIComponent(hash[1]) : addressParam('open');
}

interface ListPartsInput {
  /** Every question of the exam, and the rows the filter shows. */
  allRows: SheetRowView[];
  rows: SheetRowView[];
  layout: TicketLayout;
  /** The filter and the mode: another view of the list starts from its own beginning. */
  scope: string;
  /** What the rows are filtered by is read (answers, what is left): until then their number says nothing. */
  settled: boolean;
  /** Open the first part of a view nobody has touched yet. */
  openFirst: boolean;
  line: Parameters<typeof partLine>[2];
}

export interface ListParts {
  /** Null: the list is short and stands whole. */
  parts: SheetPartView[] | null;
  toggle: (key: string) => void;
  setAll: (open: boolean) => void;
  partOf: (questionId: string) => string | null;
}

/**
 * Which parts of a long list are open. Nothing moves under the reader: once a view is folded (or stands whole) it stays
 * so while its rows change, and what was opened stays open until it is folded by hand. Printing opens every part.
 */
export function useListParts({ allRows, rows, layout, scope, settled, openFirst, line }: ListPartsInput): ListParts {
  const [firstScope] = useState(scope);
  const [linked] = useState(linkedQuestion);
  const [chosen, setChosen] = useState<{ scope: string; keys: readonly string[] } | null>(() => {
    const kept = addressParam('part');
    return kept && /^\d+(\.\d+)*$/.test(kept) ? { scope, keys: kept === NONE_OPEN ? [] : kept.split('.') } : null;
  });
  const [printing, setPrinting] = useState(false);

  // The parts follow the questions, not their marks (a check against the lectures repaints the rows all the time).
  const shape = allRows.map((row) => row.question.id).join(' ');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const parts = useMemo<ListPart[]>(() => listParts(allRows.map((row) => row.question), layout), [shape, layout]);

  const view = `${scope} ${settled}`;
  const held = useRef<{ view: string; folded: boolean } | null>(null);
  if (rows.length > 0 && held.current?.view !== view) held.current = { view, folded: rows.length > SHORT_LIST };
  const folded = parts.length > 1 && held.current?.view === view && held.current.folded;

  const first = useRef<string | null>(null);
  if (openFirst && folded) first.current = scope;

  const shown = parts.map((part) => ({ part, rows: rows.filter((row) => part.ids.has(row.question.id)) })).filter((item) => item.rows.length > 0);
  const partOf = useCallback((questionId: string) => parts.find((part) => part.ids.has(questionId))?.key ?? null, [parts]);

  const linkedPart = scope === firstScope && linked ? partOf(linked) : null;
  const picked = chosen?.scope === scope ? chosen.keys : null;
  const open = new Set(picked ?? (linkedPart ? [linkedPart] : first.current === scope && shown.length > 0 ? [shown[0].part.key] : []));
  // A link to a question opens its part even when the address keeps others open.
  const linkedOnce = useRef(false);
  if (picked && linkedPart && !linkedOnce.current) open.add(linkedPart);

  const choose = (keys: Iterable<string>) => {
    linkedOnce.current = true;
    setChosen({ scope, keys: [...keys].sort((a, b) => Number(a) - Number(b)) });
  };

  const kept = folded && picked ? picked.join('.') || NONE_OPEN : null;
  const loaded = allRows.length > 0;
  useEffect(() => {
    if (loaded) setAddressParams({ part: kept });
  }, [loaded, kept]);

  // The browser prints what is on the page: every part is opened for it and folded again after.
  useEffect(() => {
    if (!folded) return undefined;
    const before = () => flushSync(() => setPrinting(true));
    const after = () => setPrinting(false);
    window.addEventListener('beforeprint', before);
    window.addEventListener('afterprint', after);
    return () => {
      window.removeEventListener('beforeprint', before);
      window.removeEventListener('afterprint', after);
    };
  }, [folded]);

  // The row a link, a reload or «Назад» leads to was not on the page when the browser looked for its place: in a long
  // list it is brought into view once (#exam-q-<id> in any list).
  useEffect(() => {
    if (!loaded || !linked) return;
    const row = document.getElementById(`exam-q-${linked}`);
    if (row && (row.closest('.ex-part') || window.location.hash)) row.scrollIntoView?.({ block: 'center' });
  }, [loaded, linked]);

  return {
    parts: folded
      ? shown.map((item) => ({
          key: item.part.key,
          title: item.part.title,
          line: partLine(item.part, item.rows, line),
          open: printing || open.has(item.part.key),
          rows: item.rows,
        }))
      : null,
    toggle: (key) => {
      const next = new Set(open);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      choose(next);
    },
    setAll: (all) => choose(all ? parts.map((part) => part.key) : []),
    partOf,
  };
}
