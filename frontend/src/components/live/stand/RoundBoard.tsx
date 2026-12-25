/**
 * What the projector's board shows of a movement round, the same in the full game (StandScreen) and in a battle
 * (MixedBoard): the options with their live counts, the right answer or answers, how many made it.
 */
import { useLayoutEffect, useRef, type MutableRefObject, type RefObject } from 'react';
import { STAND_LETTERS, resKeys, type MoveKind, type StandNumber, type StandResult } from '../../../lib/live/move';
import { ZONE_COLOURS } from '../../../lib/live/three';
import { numberAnswer } from '../../../lib/live/numbers';
import type { ShownPictures } from '../../../lib/live/pictures';
import { nb } from '../host/copy';
import { BATTLE_3D, MULTI_ZONES, RANGES, STAND } from './copy';
import { OptionPic } from './figure';
import type { RoundWords } from './rounds/types';

function Letter({ i, big = false }: { i: number; big?: boolean }) {
  return (
    <span className={`lvst-letter${big ? ' lvst-letter--big' : ''}`} style={{ background: ZONE_COLOURS[i % ZONE_COLOURS.length] }}>
      {STAND_LETTERS[i] ?? '?'}
    </span>
  );
}

/** A number played as ranges, or several right zones: said under the round's own line. */
export function RoundHint({ ranges, multi }: { ranges: boolean; multi: number | undefined }) {
  if (ranges) return <span className="lvbt-multi">{RANGES.hint}</span>;
  return multi && multi > 1 ? <span className="lvbt-multi">{MULTI_ZONES.hint(multi)}</span> : null;
}

/** `num`: a number played as ranges, the true value under its right range (20261102090200_live_ranges.sql). */
export function RightAnswer({ text, options, keys, num }: { text: string; options: readonly string[]; keys: readonly number[]; num: StandNumber | null }) {
  const many = keys.length > 1;
  return (
    <div className="lvst-q lvst-q--reveal lvbt-q" aria-label={many ? BATTLE_3D.rightMany : STAND.right}>
      {/* the question stays for the teacher's word about it */}
      <span className="lvst-hint lvmv-asked">{text}</span>
      <div className="lvst-answer" data-many={many ? '' : undefined}>
        {keys.map((k) => (
          <span key={k} className="lvbt-key">
            <Letter i={k} big />
            <span>{options[k]}</span>
          </span>
        ))}
      </div>
      {num && num.forms.length > 0 ? <span className="lvbt-range-value">{RANGES.value(numberAnswer(num.forms, num.tolerance, num.unit))}</span> : null}
    </div>
  );
}

export interface RoundOptionsProps {
  options: readonly string[];
  /** The right ones, once they are told. */
  keys: readonly number[] | null;
  /** The round's final counts; null: the scene writes the live ones through `countRefs`. */
  counts: readonly number[] | null;
  pics: ShownPictures['options'] | undefined;
  countRefs: RefObject<Array<HTMLElement | null>>;
  /** Out: where they end, px of the stage from its top (as asked: the camera stays put when the answer is told). */
  belowRef?: MutableRefObject<number>;
}

/** An answer longer than this is set smaller, in two lines. */
const SHORT = 16;

export function RoundOptions({ options, keys, counts, pics, countRefs, belowRef }: RoundOptionsProps) {
  const listRef = useRef<HTMLOListElement>(null);
  // a render or two a question: a picture, a hint line and a second row of answers push them down, over the signs
  useLayoutEffect(() => {
    const list = listRef.current;
    if (!belowRef || !list || keys) return;
    const head = list.offsetParent as HTMLElement | null;
    belowRef.current = (head?.offsetTop ?? 0) + list.offsetTop + list.offsetHeight;
  });
  return (
    <ol
      ref={listRef}
      className="lvst-options lvbt-options lvmv-options"
      data-revealed={keys ? '' : undefined}
      data-wide={options.length > 4 ? '' : undefined}
      data-long={options.some((text) => text.length > SHORT) ? '' : undefined}
      style={{ ['--n' as string]: Math.min(options.length, options.length > 4 ? 3 : 4) }}
    >
      {options.map((text, i) => (
        <li key={i} data-key={keys?.includes(i) ? '' : undefined} data-dim={keys && !keys.includes(i) ? '' : undefined}>
          <Letter i={i} />
          <OptionPic pic={pics?.[i]} />
          <span className="lvst-opt-text">{text}</span>
          <b
            // its own element once the round's counts are here: the scene wrote the live ones past React
            key={counts ? 'final' : 'live'}
            className="lvst-opt-count"
            ref={(el) => {
              if (countRefs.current) countRefs.current[i] = el;
            }}
          >
            {counts ? nb(counts[i] ?? 0) : '0'}
          </b>
        </li>
      ))}
    </ol>
  );
}

/**
 * How many the round counts: the living who stood through it, or, where it says «Верно», everyone who answered right, the
 * ghosts too, as on the chip beside it.
 */
export function countOf(kind: MoveKind, res: StandResult): number {
  if (kind === 'stand' || kind === 'chase') return res.stood;
  return Math.min(res.of, resKeys(res).reduce((sum, k) => sum + (res.counts[k] ?? 0), 0));
}

/** «Устояли 14 из 24», in the round's own verb. */
export function Counted({ words, n, of }: { words: RoundWords; n: number; of: number }) {
  const line = words.counted(n, of);
  return (
    <div className="lvst-stood">
      {n > 0 ? (
        <>
          {line.before}
          <b>{line.n}</b>
          {line.after}
        </>
      ) : (
        words.nobody
      )}
    </div>
  );
}
