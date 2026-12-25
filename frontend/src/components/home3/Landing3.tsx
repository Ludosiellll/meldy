/**
 * The landing (owner, 23.12: «на главном экране тоже это все отразить надо, плюс в целом его переделать можешь покрасивее
 * как-то»): the first screen with the drawn film (HeroTop), the games on the projector (GamesStage), the student's part
 * (Study), the test constructor with a small studio to touch (Builder), the end and the footer. The first screen is also
 * in index.html as plain HTML (#static-hero), so it paints before any script; this page takes its place without a visible
 * change.
 */
import { startTransition, useCallback, useEffect, useLayoutEffect, useRef, useState, type MouseEvent, type SyntheticEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import { onThinConnection, prefetchLink } from '../../lib/prefetch';
import { usePrefersReducedMotion } from '../landing/usePrefersReducedMotion';
import Builder from './Builder';
import { CTA, FINAL, FOOTER_NOTE, FOOTER_PRIVACY, NAV, bind } from './copy3';
import { landingGames, type GameId } from './games';
import GamesStage from './GamesStage';
import HeroFilm, { type Floor } from './HeroFilm';
import HeroTop from './HeroTop';
import kneel from './kneel.webp';
import Study from './Study';
import './hero3.css';
import './home3.css';

/** The width at which the film's phone cut is taken (hero3.css has the same). */
export const PHONE_QUERY = '(max-width: 640px)';
/** The width at which the lecture is shown in the app's phone layout: its wide one would be too small to read. */
export const NARROW_QUERY = '(max-width: 1180px)';

/** The colour of the browser's bar: the app's light canvas (theme-init.js) and this page's paper (hero3.css). */
const CANVAS = '#f3f3f0';
const PAPER = '#fdfdfd';

/** Whether the screen matches when the page opens: read once, so only one of two cuts is ever fetched. */
function atOpen(query: string): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(query).matches;
}

/** True once the window's load event has fired: no part of a video is fetched before the page's own files. */
function useWindowLoaded(): boolean {
  const [loaded, setLoaded] = useState(() => typeof document !== 'undefined' && document.readyState === 'complete');
  useEffect(() => {
    if (loaded) return undefined;
    const done = () => setLoaded(true);
    if (document.readyState === 'complete') {
      done();
      return undefined;
    }
    window.addEventListener('load', done, { once: true });
    return () => window.removeEventListener('load', done);
  }, [loaded]);
  return loaded;
}

/**
 * The header comes once the first screen has gone, and leaves when it is back: at the top the film, one button and the
 * two doors are all there is. Out of sight it is out of the keyboard's way too (visibility in home3.css).
 */
function Header() {
  const bar = useRef<HTMLElement>(null);
  const [past, setPast] = useState(false);
  /** The end of the page has the same blue button: while it is in view, the header's own is away. */
  const [atEnd, setAtEnd] = useState(false);
  useEffect(() => {
    const end = document.getElementById('end');
    if (!end || typeof IntersectionObserver === 'undefined') return undefined;
    const observer = new IntersectionObserver((entries) => setAtEnd(entries[entries.length - 1].isIntersecting), { threshold: 0.5 });
    observer.observe(end);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    const top = document.getElementById('top');
    if (!top || typeof IntersectionObserver === 'undefined') return undefined;
    // The line the first screen's lower edge has to cross is the header's own, two pixels below it: a press on a game's
    // name brings the row exactly under the header, and that counts as gone.
    const height = bar.current?.offsetHeight ?? 64;
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[entries.length - 1];
        setPast(!entry.isIntersecting && entry.boundingClientRect.bottom <= height + 3);
      },
      { rootMargin: `-${height + 2}px 0px 0px 0px` },
    );
    observer.observe(top);
    return () => observer.disconnect();
  }, []);
  return (
    <header ref={bar} className={`p3-bar${past ? ' is-past' : ''}${atEnd ? ' is-end' : ''}`}>
      <a className="h3-logo" href="/" aria-label="Meldy, наверх">
        Meldy
      </a>
      <nav aria-label="Главное меню">
        {NAV.map((item) => (
          <a key={item.id} className="h3-quiet" href={`#${item.id}`}>
            {item.label}
          </a>
        ))}
      </nav>
      <a className="h3-btn h3-btn--blue p3-bar-try" href="/try" aria-label={CTA.example}>
        {CTA.exampleShort}
        <span>{CTA.exampleRest}</span>
      </a>
      {/* The last one: where the first screen has it, and still at the edge when the button beside it is away. */}
      <a className="h3-quiet p3-bar-in" href="/login">
        {CTA.signIn}
      </a>
    </header>
  );
}

function End() {
  return (
    <section id="end" className="p3-end" aria-labelledby="end-h">
      <h2 id="end-h" className="p3-h2">
        {bind(FINAL.title)}
      </h2>
      <img src={kneel} alt="" width={576} height={480} loading="lazy" decoding="async" />
      <div className="p3-end-acts">
        <a className="h3-btn h3-btn--blue" href="/try">
          {CTA.example}
        </a>
        <a className="h3-link" href="/register">
          {CTA.signUp}
        </a>
      </div>
    </section>
  );
}

export default function Landing3() {
  const navigate = useNavigate();
  const { user, requestSession } = useAuth();
  const loaded = useWindowLoaded();
  const reduce = usePrefersReducedMotion();
  const [phone] = useState(() => atOpen(PHONE_QUERY));
  const [narrow] = useState(() => atOpen(NARROW_QUERY));
  const [thin] = useState(onThinConnection);

  useEffect(() => {
    if (user) navigate('/dashboard');
  }, [user, navigate]);

  // The first screen renders alone; the parts below it render next, as a transition React splits into short pieces,
  // so building the long page never blocks a frame.
  const [rest, setRest] = useState(false);
  useEffect(() => startTransition(() => setRest(true)), []);
  // An address with a part in it (/#builder) lands on it once it is there.
  useEffect(() => {
    if (!rest || !window.location.hash) return;
    document.getElementById(decodeURIComponent(window.location.hash.slice(1)))?.scrollIntoView();
  }, [rest]);

  // A guest's session is not read on the landing (contexts/AuthContext); the next screen gets it as before.
  useEffect(() => () => requestSession?.(), [requestSession]);

  // This page takes the static first screen's place in the same frame (same markup, same styles).
  useLayoutEffect(() => {
    document.getElementById('static-hero')?.remove();
    document.documentElement.classList.add('sh-off');
  }, []);

  // The browser's own bar takes the page's paper while this page is open (the app's canvas is a shade darker).
  useEffect(() => {
    const bars = [...document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')].filter((meta) => meta.content === CANVAS);
    for (const meta of bars) meta.content = PAPER;
    return () => {
      for (const meta of bars) if (meta.content === PAPER) meta.content = CANVAS;
    };
  }, []);

  const games = landingGames();
  const [game, setGame] = useState<GameId>(games[0].id);
  const open = games.find(({ id }) => id === game) ?? games[0];

  // The page's links are plain anchors (the static first screen has them too): inner ones go through the router, the ones
  // to a part of this page glide to it.
  const follow = (event: MouseEvent<HTMLDivElement>) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = (event.target as Element).closest('a');
    const href = link?.getAttribute('href');
    if (!link || !href || link.target) return;
    const behavior = reduce ? 'auto' : 'smooth';
    if (href.startsWith('#')) {
      const part = document.getElementById(href.slice(1));
      if (!part) return;
      event.preventDefault();
      // A game's name pressed with the recording already in view opens the game and moves nothing.
      const at = part.getBoundingClientRect().top;
      if (link.dataset.game && at >= 0 && at < window.innerHeight * 0.3) return;
      part.scrollIntoView({ behavior });
      window.history.replaceState(window.history.state, '', href);
      // As a plain anchor does: the next Tab goes on from the part, not from the link left above.
      if (!link.dataset.game) {
        part.tabIndex = -1;
        part.focus({ preventScroll: true });
      }
      return;
    }
    if (!href.startsWith('/') || href.startsWith('//')) return;
    event.preventDefault();
    if (href === '/') window.scrollTo({ top: 0, behavior });
    else navigate(href);
  };

  // What a link leads to is fetched when the visitor points at, touches or focuses it (nothing at idle): a screen's file,
  // a game's two first frames.
  const intent = (event: SyntheticEvent<HTMLDivElement>) => {
    const link = (event.target as Element).closest?.('a');
    const href = link?.getAttribute('href');
    if (href?.startsWith('/') && !href.startsWith('//')) prefetchLink(href);
    const next = loaded && games.find(({ id }) => id === link?.dataset.game);
    if (next && next.id !== game) for (const cut of [next.wall, next.phone]) new Image().src = cut.poster;
  };

  // The film goes over its first drawing, once; on a thin connection its last drawing and a button stand instead.
  const [floor, setFloor] = useState<Floor | undefined>(thin ? 'end' : undefined);
  const onFloor = useCallback((next: Floor) => setFloor(next), []);
  const film = loaded ? <HeroFilm phone={phone} thin={thin} onFloor={onFloor} /> : null;
  // Before the load event, and on a thin connection, the study's recordings are their first frames; reduced motion is
  // the player's own rule (undefined).
  const still = !loaded || thin || undefined;

  return (
    <div className="h3" onClick={follow} onPointerOver={intent} onTouchStart={intent} onFocus={intent}>
      {rest ? <Header /> : null}
      <HeroTop film={film} filmEnd={thin} floor={floor} game={open.id} onGame={setGame} stage={rest ? <GamesStage games={games} open={open} still={!loaded} thin={thin} /> : null}>
        {rest ? (
          <>
            <Study narrow={narrow} still={still} />
            <Builder />
            <End />
          </>
        ) : null}
      </HeroTop>
      {rest ? (
        <footer className="p3-foot">
          <p>
            {bind(FOOTER_NOTE)} <a href="/privacy">{FOOTER_PRIVACY}</a>
          </p>
        </footer>
      ) : null}
    </div>
  );
}
