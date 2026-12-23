import type { CSSProperties, ReactNode } from 'react';
import { LANDING_FILM_END, LANDING_FILM_PHONE, LANDING_FILM_WIDE } from '../../lib/footage';
import { CTA, DOORS, FILM, GAMES_SECTION, HEADLINE, INTRO, bind } from './copy3';
import { landingGames, type GameId } from './games';
import type { Floor } from './HeroFilm';

/** The arrow of a door: it leads down the page. Drawn, never fetched with Onest's symbols file. */
function DownIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 4v16M5 13l7 7 7-7" />
    </svg>
  );
}

interface HeroTopProps {
  film?: ReactNode;
  filmEnd?: boolean;
  /** The film's floor the page continues: the desk's at the start, none in the middle, the last drawing's (HeroFilm). */
  floor?: Floor;
  /** The game open on the stage (the first by default): its name in the row is marked. */
  game?: GameId;
  onGame?: (id: GameId) => void;
  stage?: ReactNode;
  children?: ReactNode;
}

/**
 * The landing's first screen (owner, 23.12: «его переделать можешь покрасивее»): the drawn film lies on the page's own
 * paper with no card round it, runs into the top right corner, and its floor goes on to the left edge of the window. The
 * headline, one sentence and one blue button stand on that floor; under it are the two doors, «Я учусь» and «Я
 * преподаю», the page's main choice. Then the row of the games' names, seen without scrolling on a laptop.
 *
 * index.html carries the same markup as plain HTML (#static-hero, painted before any script; hero3.test.tsx compares the
 * two), so it is links, text and one poster only: the page lays the video over the poster (`film`) after the window's load
 * event. The names are plain links to the games' part, so they work before any script too; the page opens the game that
 * was pressed (`onGame`). The page turns the inner links into the app's navigation by one click handler on its root.
 *
 * The film's picture is its first drawing, so the film starts from what is seen; with reduced motion, and where the page
 * says so (`filmEnd`), it is the last one, with the name.
 */
export default function HeroTop({ film, filmEnd = false, floor = filmEnd ? 'end' : undefined, game, onGame, stage, children }: HeroTopProps) {
  const games = landingGames();
  const open = games.find(({ id }) => id === game) ?? games[0];
  return (
    <main>
      <section id="top" className="h3-sheet" data-floor={floor} aria-labelledby="h3-title">
        <div className="h3-bar">
          <a className="h3-logo" href="/" aria-label="Meldy, главная">
            Meldy
          </a>
          <a className="h3-quiet" href="/play">
            {CTA.code}
          </a>
          <a className="h3-quiet" href="/login">
            {CTA.signIn}
          </a>
        </div>
        <div className="h3-film">
          <picture>
            {filmEnd ? null : (
              <>
                <source media="(prefers-reduced-motion: reduce)" srcSet={LANDING_FILM_END} />
                <source media="(max-width: 640px)" srcSet={LANDING_FILM_PHONE.poster} />
              </>
            )}
            <img
              className="h3-film-poster"
              src={filmEnd ? LANDING_FILM_END : LANDING_FILM_WIDE.poster}
              alt={FILM.alt}
              width={LANDING_FILM_WIDE.width}
              height={LANDING_FILM_WIDE.height}
              decoding="async"
            />
          </picture>
          {film}
        </div>
        <div className="h3-say">
          <h1 id="h3-title" className="h3-h1">
            {bind(HEADLINE)}
          </h1>
          <p className="h3-intro">{bind(INTRO)}</p>
          <a className="h3-btn h3-btn--blue" href="/try">
            {CTA.example}
          </a>
          <p className="h3-note">{bind(CTA.exampleNote)}</p>
        </div>
        <div className="h3-doors">
          {[DOORS.student, DOORS.teacher].map((door) => (
            <p key={door.to}>
              <a className="h3-door" href={door.to}>
                {door.who}
                <DownIcon />
              </a>
              <a className="h3-link" href={door.signUpUrl} aria-label={door.signUpLabel}>
                {door.signUp}
              </a>
            </p>
          ))}
        </div>
      </section>
      {/* The row stands on the open game's own colour (games.ts `edge`), and the recording goes on from it. */}
      <div id="games" className="h3-games" data-ink={open.ink} style={{ '--field': open.edge[0] } as CSSProperties}>
        <nav className="h3-names" aria-label={GAMES_SECTION.pick}>
          {games.map(({ id, name }) => (
            <a key={id} href="#games" data-game={id} aria-current={open.id === id ? 'true' : undefined} onClick={onGame ? () => onGame(id) : undefined}>
              {bind(name)}
            </a>
          ))}
        </nav>
        {stage}
      </div>
      {children}
    </main>
  );
}
