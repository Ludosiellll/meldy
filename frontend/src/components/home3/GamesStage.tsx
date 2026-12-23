/**
 * The games' part of the landing (owner, 23.12): one large recording of the projector and, in front of it, the phone of
 * one player in the same game, frame for frame. The row of names over it (HeroTop) opens a game; the field takes the
 * colours of the recording's own edge (games.ts `edge`), so the recording has no border.
 *
 * Only the open game's two videos exist, so five games weigh on the page as much as one. Every game's words are laid out
 * from the start in one place, the open one shown, so nothing below moves when another is opened.
 */
import { useEffect, useState, type CSSProperties } from 'react';
import Footage from '../film/Footage';
import { usePrefersReducedMotion } from '../landing/usePrefersReducedMotion';
import { follow } from '../../lib/footageSync';
import { CTA, GAMES_SECTION, bind } from './copy3';
import type { RecordedGame } from './games';

/** «Провести игру»: a teacher's account, then «Игры» with its «Начать игру» (Register keeps ?role= and goes to ?next=). */
export const GAME_URL = '/register?role=teacher&next=/games';

interface GamesStageProps {
  games: readonly RecordedGame[];
  open: RecordedGame;
  /** Before the window's load event: posters only, nothing fetched. */
  still: boolean;
  /** On a thin connection the recording waits for a press, as with reduced motion. */
  thin: boolean;
}

export default function GamesStage({ games, open, still, thin }: GamesStageProps) {
  const reduce = usePrefersReducedMotion();
  const [asked, setAsked] = useState(false);
  const [held, setHeld] = useState(false);
  const posters = still || ((reduce || thin) && !asked);
  const playing = !held && !((reduce || thin) && !asked);

  const [lead, setLead] = useState<HTMLVideoElement | null>(null);
  const [phone, setPhone] = useState<HTMLVideoElement | null>(null);
  useEffect(() => (lead && phone ? follow(lead, phone, open.wall.duration) : undefined), [lead, phone, open]);

  const press = () => {
    setHeld(playing);
    setAsked(true);
  };

  const [top, upper, middle, bottom] = open.edge;
  return (
    <section
      className="p3-stage"
      style={{ '--e0': top, '--e1': upper, '--e2': middle, '--e3': bottom } as CSSProperties}
      aria-labelledby="games-h"
    >
      <div className="p3-stage-head">
        <h2 id="games-h" className="p3-h2">
          {bind(GAMES_SECTION.title(games.length))}
        </h2>
        <p>{bind(GAMES_SECTION.text)}</p>
      </div>
      <div className="p3-stage-game">
        <div className="p3-stage-say" aria-live="polite">
          {games.map((game) => (
            <div key={game.id} className={game.id === open.id ? 'is-open' : undefined}>
              {/* The name is the lit one in the row above; here for a screen reader alone. */}
              <h3 className="p3-unseen">{bind(game.name)}</h3>
              <p>{bind(game.rule)}</p>
            </div>
          ))}
        </div>
        <a className="h3-btn p3-btn-stage" href={GAME_URL}>
          {CTA.game}
        </a>
      </div>
      <div className="p3-show">
        <div className="p3-wall">
          <div role="img" aria-label={open.alt}>
            <Footage key={open.id} ref={setLead} footage={open.wall} play={!held} still={posters} background="transparent" />
          </div>
          <button type="button" className="p3-play" aria-label={playing ? GAMES_SECTION.stop : GAMES_SECTION.go} title={playing ? GAMES_SECTION.stop : GAMES_SECTION.go} onClick={press}>
            <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d={playing ? 'M6 5h4v14H6zM14 5h4v14h-4z' : 'M7 4.5v15l12-7.5z'} />
            </svg>
          </button>
          <div className="p3-hand" aria-hidden="true">
            <Footage key={open.id} ref={setPhone} footage={open.phone} play={false} still={posters} fit="cover" />
          </div>
        </div>
      </div>
    </section>
  );
}
