import type { KeyboardEvent, ReactNode } from 'react';
import { KIND_WORDS, START_KINDS } from '../copySheet';
import { useRoom } from './room';

const row = (y: number, to: number) => <path d={`M38 ${y}h${to}`} className="kw-t-line" />;
const tick = (y: number) => <path d={`M16.4 ${y}l2.6 2.6 4.8-5.4`} className="kw-t-tick" />;
const square = (y: number, on: boolean) => <rect x="12" y={y} width="16" height="16" rx="4.5" className={on ? 'kw-t-ok' : 'kw-t-line'} />;
const above = <path d="M12 18h84M12 32h50" className="kw-t-line" />;
/** What a pupil will see: a drawing says it sooner than the name of the kind. */
const DRAWINGS: Record<(typeof START_KINDS)[number], ReactNode> = {
  single: <><circle cx="20" cy="18" r="8" className="kw-t-line" />{row(18, 58)}<circle cx="20" cy="42" r="8" className="kw-t-ok" />{tick(42.2)}{row(42, 44)}<circle cx="20" cy="66" r="8" className="kw-t-line" />{row(66, 52)}</>,
  multiple: <>{square(10, true)}{tick(18.2)}{row(18, 58)}{square(34, false)}{row(42, 44)}{square(58, true)}{tick(66.2)}{row(66, 52)}</>,
  truefalse: <>{above}<rect x="12" y="48" width="38" height="24" rx="8" className="kw-t-ok" /><path d="M26 60.2l3.4 3.4 6.4-7" className="kw-t-tick" /><rect x="58" y="48" width="38" height="24" rx="8" className="kw-t-line" /></>,
  short: <>{above}<rect x="12" y="48" width="84" height="24" rx="8" className="kw-t-line" /><path d="M20 60h34" className="kw-t-okline" /></>,
};

/** An empty test: what the first question will be, or where ready ones come from. */
export function StartTiles() {
  const { acts, tools, menu, words: { start } } = useRoom();
  const step = (event: KeyboardEvent<HTMLElement>) => {
    const by = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    if (!by) return;
    const stops = [...event.currentTarget.querySelectorAll<HTMLElement>('button')];
    const next = stops[stops.indexOf(document.activeElement as HTMLElement) + by];
    if (!next) return;
    event.preventDefault();
    next.focus();
  };
  const ways: ReadonlyArray<[key: string, name: string, note: string, go: (anchor: HTMLElement) => void]> = [
    ['paste', start.paste, start.pasteNote, () => tools.openPaste()],
    ['examples', start.example, start.exampleNote, (anchor) => tools.openExamples(anchor)],
    ['kinds', start.kinds, start.kindsNote, (anchor) => menu({ kind: 'add', index: 0, anchor })],
    ['lecture', start.lecture, start.lectureNote, () => tools.openLecture()],
  ];
  return (
    <section className="kw-start" aria-label={start.ask} onKeyDown={step}>
      <h2>{start.ask}</h2>
      <div className="kw-tiles">
        {START_KINDS.map((kind) => (
          <button key={kind} type="button" className="kw-tile" data-tile={kind} onClick={() => acts.add(kind, 0)}>
            <svg viewBox="0 0 108 84" aria-hidden="true">{DRAWINGS[kind]}</svg>
            <span>{KIND_WORDS[kind].name}</span>
          </button>
        ))}
      </div>
      <ul className="kw-ways">
        {ways.map(([key, name, note, go]) => (
          <li key={key}><button type="button" className="kw-way" data-way={key} onClick={(event) => go(event.currentTarget)}><span>{name}</span><small>{note}</small></button></li>
        ))}
      </ul>
    </section>
  );
}
