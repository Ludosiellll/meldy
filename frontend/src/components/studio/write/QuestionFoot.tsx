import { memo, useEffect, useState } from 'react';
import type { QuestionType } from '../copyStudio';
import { LIMITS } from '../../containers/keys/editorModel';
import { KIND_WORDS } from '../copySheet';
import { uiIcon } from '../icons';
import { useRoom } from './room';

export const chevron = (
  <svg className="kw-chev" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"><path d="M7 10l5 5 5-5" /></svg>
);

/** «1 балл»: a number typed over, or a step up and down. While it is typed it may be empty; left so, it returns. */
function Points({ id, points }: { id: string; points: number }) {
  const { data, words: { foot }, size } = useRoom();
  const [typing, setTyping] = useState<string | null>(null);
  useEffect(() => setTyping(null), [points]);
  const put = (n: number, field?: 'points') => data.settings(id, { points: Math.max(1, Math.min(LIMITS.points, n)) }, field);
  const word = foot.points(points).replace(/^\d+/, '').trim();
  const step = (label: string, sign: string, by: 1 | -1) => (
    <button type="button" className="kw-pts-b" aria-label={label} title={label} disabled={by < 0 ? points <= 1 : points >= LIMITS.points} onClick={() => put(points + by)}>{sign}</button>
  );
  return (
    <span className="kw-pts">
      {size.phone ? null : step(foot.less, '−', -1)}
      <label className="kw-pts-l">
        <input
          className="kw-pts-in" data-f="points" inputMode="numeric" autoComplete="off" maxLength={3} aria-label={foot.pointsLabel} value={typing ?? String(points)} style={{ width: `${(typing ?? String(points)).length || 1}ch` }}
          onFocus={(event) => event.target.select()}
          onChange={(event) => {
            const digits = event.target.value.replace(/\D/g, '');
            setTyping(digits);
            if (Number(digits)) put(Number(digits), 'points');
          }}
          onBlur={() => setTyping(null)}
        />
        <span aria-hidden="true">{word}</span>
      </label>
      {size.phone ? null : step(foot.more1, '+', 1)}
    </span>
  );
}

/** The tools of any block: up, down, a copy, away. */
export function footTools(room: ReturnType<typeof useRoom>, id: string, first: boolean, last: boolean) {
  const { words: { foot }, acts } = room;
  const tool = (icon: 'up' | 'down' | 'copy' | 'trash', label: string, keys: string, act: () => void, off = false) => (
    <button type="button" className="sh-icon" aria-label={label} title={`${label} (${keys})`} disabled={off} onClick={act}>{uiIcon(icon)}</button>
  );
  return (
    <span className="kw-foot-tools">
      {tool('up', foot.up, foot.upKeys, () => acts.step(id, -1), first)}
      {tool('down', foot.down, foot.downKeys, () => acts.step(id, 1), last)}
      {tool('copy', foot.copy, foot.copyKeys, () => acts.copy(id))}
      {tool('trash', foot.remove, foot.removeKeys, () => acts.remove(id))}
    </span>
  );
}

interface FootProps {
  id: string;
  kind: QuestionType;
  points: number;
  /** An explanation is written or being written: its button is not needed. */
  why: boolean;
  first: boolean;
  last: boolean;
}
/**
 * The line under an open question: its kind, its points, and what may be added to it. On a phone it keeps the first two
 * and has «+ Вопрос» of its own, which stays in reach while the keyboard is up.
 */
export const QuestionFoot = memo(function QuestionFoot({ id, kind, points, why, first, last }: FootProps) {
  const room = useRoom();
  const { data, acts, pictures, place, menu, size, words: { foot, add } } = room;
  return (
    <div className="kw-foot" data-foot="">
      <button type="button" className="kw-pick" data-pick="" aria-haspopup="menu" aria-label={`${foot.kind}: ${KIND_WORDS[kind].name}`} onClick={(event) => { if (data.may(id, 'kind')) menu({ kind: 'kind', id, anchor: event.currentTarget }); }}>
        <span>{KIND_WORDS[kind].name}</span>{chevron}
      </button>
      <Points id={id} points={points} />
      {size.phone ? null : (
        <span className="kw-foot-words">
          <button type="button" className="sh-words" onClick={() => pictures.pick({ kind: 'stem', blockId: id })}>{foot.picture}</button>
          {why ? null : <button type="button" className="sh-words" onClick={() => place.open(id, 'why')}>{foot.why}</button>}
        </span>
      )}
      <button type="button" className="sh-words" data-more="" aria-haspopup="menu" onClick={(event) => menu({ kind: 'question', id, anchor: event.currentTarget })}>{foot.more}{chevron}</button>
      {size.phone ? <button type="button" className="sh-ink kw-foot-add" data-foot-add="" onClick={() => acts.next(id, true)}>{uiIcon('plus')}{add.question}</button> : footTools(room, id, first, last)}
    </div>
  );
});
