/** The cards of the phone's play screen (StandPlay.tsx): the options, the own result, the first five. */
import { memo, type CSSProperties, type MutableRefObject } from 'react';
import type { ShownPicture } from '../../../../lib/live/pictures';
import type { StandTopEntry } from '../../../../lib/live/move/protocol';
import { sharedPlaces } from '../../../../lib/live/rules';
import { toPlayerLook } from '../../../../lib/live/three/look';
import type { Look } from '../../../../lib/live/types';
import { optionSize } from '../../player/options';
import type { MixedOutcome } from '../mixed';
import { Thumb } from './Thumb';
import { LETTERS, points, ZONE_COLOURS, type Outcome } from './words';

/** Longer than this an option does not fit half of the card: one column. */
const LONG_OPTION = 20;

const Check = () => (
  <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
    <path d="M4 10.5L7 13.5L12.5 4.5" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/** An option's picture beside its text; nothing for an option without one. */
export function OptionPic({ pic, className }: { pic: ShownPicture | undefined; className: string }) {
  if (pic === undefined) return null;
  return <span className={className}>{pic ? <img src={pic} alt="" decoding="async" /> : null}</span>;
}

/** The rows of the list on the screen: the loop marks the one under the character. */
export type OptionRows = MutableRefObject<Array<HTMLLIElement | null>>;

/** The options in the question card over the picture: small, in two columns while they are short. */
export const CardOptions = memo(function CardOptions({ options, rows, pics }: { options: readonly string[]; rows: OptionRows; pics: ReadonlyArray<ShownPicture | undefined> }) {
  return (
    <ol className="sp-qopts" aria-label="Ответы" data-long={options.length <= 4 && options.some((o) => o.length > LONG_OPTION) ? 'true' : undefined}>
      {options.map((text, i) => (
        <li
          key={i}
          ref={(el) => {
            rows.current[i] = el;
          }}
          style={{ '--zone': ZONE_COLOURS[i] } as CSSProperties}
        >
          <b aria-hidden="true">{LETTERS[i]}</b>
          <OptionPic pic={pics[i]} className="sp-qopts__pic" />
          <span>
            <span className="lp-sr">{`${LETTERS[i]}. `}</span>
            {text}
          </span>
        </li>
      ))}
    </ol>
  );
});

/** The options as rows: the letter on the zone's colour, the text. The row under the character is marked by the loop. */
export const Options = memo(function Options({
  options,
  keyIndex,
  choice,
  rows,
  pics,
  value = null,
}: {
  options: readonly string[];
  /** Every right zone once the round is closed (several for a question of several right answers), else null. */
  keyIndex: readonly number[] | null;
  choice: number | null;
  rows: OptionRows;
  pics: ReadonlyArray<ShownPicture | undefined>;
  /** A number played as ranges: the true value, said under the right range once closed. */
  value?: string | null;
}) {
  return (
    <ol className="sp-opts" aria-label="Ответы">
      {options.map((text, i) => {
        const mark = keyIndex === null ? undefined : keyIndex.includes(i) ? 'key' : i === choice ? 'wrong' : 'dim';
        return (
          <li
            key={i}
            ref={(el) => {
              rows.current[i] = el;
            }}
            className="sp-opt"
            data-size={optionSize(text)}
            data-mark={mark}
            style={{ '--zone': ZONE_COLOURS[i] } as CSSProperties}
          >
            <span className="sp-opt__l" aria-hidden="true">
              {LETTERS[i]}
            </span>
            <OptionPic pic={pics[i]} className="sp-opt__pic" />
            <span className="sp-opt__t">
              <span className="lp-sr">{`${LETTERS[i]}. `}</span>
              {text}
              {mark === 'key' && <span className="lp-sr">. Верный ответ</span>}
              {mark === 'wrong' && <span className="lp-sr">. Ваш ответ</span>}
            </span>
            {mark === 'key' && value ? <span className="sp-opt__value">{value}</span> : null}
            {mark === 'key' && (
              <span className="sp-opt__ok" aria-hidden="true">
                <Check />
              </span>
            )}
            {mark === 'wrong' && (
              <span className="sp-opt__you" aria-hidden="true">
                Ваш ответ
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
});

export function Board({ top, you }: { top: readonly StandTopEntry[]; you: number | null }) {
  // equal points, the same place («1, 2, 2, 4»)
  const places = sharedPlaces(top.map((r) => r.pts));
  return (
    <ol className="sp-board" aria-label="Первая пятёрка">
      {top.map((row, i) => {
        const l = toPlayerLook(row.look);
        return (
          <li key={i} className="sp-board__row" data-me={row.id !== null && row.id === you ? 'true' : undefined}>
            <span className="sp-board__n">{places[i]}</span>
            <Thumb body={l.body} colour={l.colour} hat={l.hat} size={34} />
            <span className="sp-board__name">{row.name}</span>
            <span className="sp-board__pts">{points(row.pts)}</span>
          </li>
        );
      })}
    </ol>
  );
}

/** A mixed round's tones in the card's colours: a thaw is good news, a void round a neutral note. */
export const MIXED_TONE: Record<MixedOutcome['tone'], Outcome['tone']> = { ok: 'ok', thaw: 'ok', frozen: 'fell', seen: 'seen', void: 'seen' };

export function OutcomeCard({ outcome, look, fell, ice = false }: { outcome: Outcome; look: Look; fell: boolean; ice?: boolean }) {
  return (
    <section className="sp-card sp-out" data-tone={outcome.tone} role="status" aria-live="polite">
      <div className="sp-out__text">
        <h2 className="sp-out__title">{outcome.title}</h2>
        {outcome.big && <b className="sp-out__big">{outcome.big}</b>}
        {outcome.lines.map((line) => (
          <p key={line} className="sp-out__line">
            {line}
          </p>
        ))}
      </div>
      <Thumb body={look.body} colour={look.colour} hat={look.hat} size={92} className={ice ? 'sp-thumb--ice' : fell || outcome.tone === 'ghost' ? 'sp-thumb--ghost' : 'sp-thumb--joy'} />
    </section>
  );
}
