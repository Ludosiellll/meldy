import { memo, type KeyboardEvent, type PointerEvent } from 'react';

const Chevron = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10l5 5 5-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
);

/** One set of hands for all rows, the same for the life of the column: a row is drawn again only when its words change. */
export interface RowHands {
  open: (id: string) => void;
  page: (page: number) => void;
  fold: (page: number) => void;
  grab: (id: string, event: PointerEvent) => void;
  keys: (event: KeyboardEvent, key: string) => void;
}
interface Spot {
  rowKey: string;
  top: number;
  /** The place among all rows, from 1: most of them are not in the page. */
  place: number;
  of: number;
  /** The one row the Tab key stops at. */
  stop: boolean;
  /** Where the person is now. */
  current: boolean;
  hands: RowHands;
}

/** A question or a heading. `n` null: a heading. `lack`: the words of what is missing. */
export const LineRow = memo(function LineRow({ id, n, words, lack, dim, rowKey, top, place, of, stop, current, hands }: Spot & { id: string; n: number | null; words: string; lack: string | null; dim: boolean }) {
  return (
    <li className="kc-li" style={{ top }} aria-setsize={of} aria-posinset={place}>
      <button
        type="button"
        className="kc-row"
        data-toc={id}
        data-head={n === null ? '' : undefined}
        data-dim={dim || undefined}
        aria-current={current || undefined}
        tabIndex={stop ? 0 : -1}
        data-stop={stop || undefined}
        title={lack ?? words}
        onClick={() => hands.open(id)}
        onPointerDown={(event) => hands.grab(id, event)}
        onKeyDown={(event) => hands.keys(event, rowKey)}
      >
        {n === null ? null : <span className="kc-n">{n}</span>}
        <span className="kc-words">{words}</span>
        {lack ? <i className="kc-dot" role="img" aria-label={lack} /> : null}
      </button>
    </li>
  );
});

export const PageRow = memo(function PageRow({ page, title, questions, shut, foldLabel, rowKey, top, place, of, stop, current, hands }: Spot & { page: number; title: string; questions: number; shut: boolean; foldLabel: string }) {
  return (
    <li className="kc-li kc-page" style={{ top }} data-toc-page={page} aria-setsize={of} aria-posinset={place}>
      <button type="button" className="kc-fold" aria-expanded={!shut} aria-label={foldLabel} tabIndex={-1} onClick={() => hands.fold(page)}><Chevron /></button>
      <button type="button" className="kc-title" tabIndex={stop ? 0 : -1} data-stop={stop || undefined} title={title} aria-current={current || undefined} onClick={() => hands.page(page)} onKeyDown={(event) => hands.keys(event, rowKey)}>
        <span className="kc-words">{title}</span>
        <small>{questions}</small>
      </button>
    </li>
  );
});
