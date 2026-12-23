import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import Landing3, { NARROW_QUERY, PHONE_QUERY } from './Landing3';
import { BUILD_URL } from './Builder';
import { BUILDER_SECTION, CTA, DOORS, FILM, FINAL, GAMES_SECTION, HEADLINE, NAV, SAMPLE_TEST_URL, STUDY, bind } from './copy3';
import { landingGames } from './games';
import { GAME_URL } from './GamesStage';
import { LANDING_FILM_END, LANDING_FILM_WIDE, LANDING_LECTURE_PHONE, LANDING_LECTURE_WIDE, LANDING_ORAL, LANDING_PLAN } from '../../lib/footage';
import { returnToFromSearch } from '../../lib/returnTo';

interface NodeFs {
  readFileSync(path: string, encoding: 'utf8'): string;
}
// A specifier TypeScript does not resolve: the project has no Node types, and the test only runs in Node.
const NODE_FS: string = 'node:fs';
const HERE = decodeURIComponent(import.meta.url.replace(/^file:\/\//, ''));

const auth = vi.hoisted(() => ({ requestSession: vi.fn() }));
vi.mock('../../hooks/useAuth', () => ({
  useAuth: () => ({ user: null, requestSession: auth.requestSession }),
}));

class SilentObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
  takeRecords() {
    return [];
  }
}

/** An IntersectionObserver that says at once that everything is on screen (every player near and in view). */
class SeenObserver {
  constructor(private callback: (entries: Array<{ isIntersecting: boolean }>) => void) {}
  observe() {
    this.callback([{ isIntersecting: true }]);
  }
  unobserve() {}
  disconnect() {}
  takeRecords() {
    return [];
  }
}

function Where() {
  const { pathname, search } = useLocation();
  return (
    <p data-search={search}>Адрес: {pathname}</p>
  );
}

function renderLanding() {
  return render(
    <MemoryRouter initialEntries={['/']}>
      <Routes>
        <Route path="/" element={<Landing3 />} />
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  );
}

/** The header's observer: `scrollPast(true)` says the first screen has gone, `false` that it is back. */
let scrollPast: (past: boolean) => void = () => undefined;
class TopObserver extends SilentObserver {
  constructor(private callback: (entries: Array<{ isIntersecting: boolean; boundingClientRect: { bottom: number } }>) => void) {
    super();
  }
  observe(target?: Element) {
    if (target?.id === 'top') scrollPast = (past) => act(() => this.callback([{ isIntersecting: !past, boundingClientRect: { bottom: past ? -40 : 600 } }]));
  }
}

const games = landingGames();

/** matchMedia answering `phone` for the page's narrow widths and no to everything else (reduced motion included). */
function stubScreen(phone: boolean, reduce = false) {
  const asked: string[] = [];
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => {
      asked.push(query);
      return { matches: (phone && (query === PHONE_QUERY || query === NARROW_QUERY)) || (reduce && query.includes('reduced-motion')), media: query, addEventListener: vi.fn(), removeEventListener: vi.fn(), addListener: vi.fn(), removeListener: vi.fn() };
    }),
  );
  return asked;
}

/** The page before the window's load event (jsdom's document is already complete). */
function beforeLoad() {
  Object.defineProperty(document, 'readyState', { configurable: true, get: () => 'interactive' });
  return () => {
    delete (document as unknown as { readyState?: string }).readyState;
    act(() => {
      window.dispatchEvent(new Event('load'));
    });
  };
}

beforeEach(() => {
  vi.stubGlobal('IntersectionObserver', SilentObserver);
  vi.stubGlobal('ResizeObserver', SilentObserver);
  stubScreen(false);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  delete (document as unknown as { readyState?: string }).readyState;
  document.documentElement.classList.remove('sh-off');
  document.getElementById('static-hero')?.remove();
});

describe('the landing (owner, 23.12)', () => {
  it('opens on the film, the headline, one sentence, one blue button and two doors; no menu', () => {
    renderLanding();
    const top = document.getElementById('top')!;
    expect(within(top).getByRole('heading', { level: 1, name: bind(HEADLINE) })).toBeInTheDocument();
    expect(within(top).getByRole('img', { name: FILM.alt })).toHaveAttribute('src', LANDING_FILM_WIDE.poster);
    expect(top.querySelector('.fo-poster')).toHaveAttribute('src', LANDING_FILM_WIDE.poster);
    expect(within(top).queryByRole('navigation')).toBeNull();
    expect(top.querySelectorAll('.h3-btn')).toHaveLength(1);
    expect(within(top).getAllByRole('link').map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
      ['Meldy', '/'],
      [CTA.code, '/play'],
      [CTA.signIn, '/login'],
      [CTA.example, '/try'],
      [DOORS.student.who, '#study'],
      [DOORS.student.signUp, '/register?role=student'],
      [DOORS.teacher.who, '#games'],
      [DOORS.teacher.signUp, '/register?role=teacher'],
    ]);
    // a screen reader hears which account each of the two equal links makes
    expect(within(top).getByRole('link', { name: DOORS.student.signUpLabel })).toHaveAttribute('href', '/register?role=student');
    expect(within(top).getByRole('link', { name: DOORS.teacher.signUpLabel })).toHaveAttribute('href', '/register?role=teacher');
  });

  it('a door leads to its part of the page', () => {
    renderLanding();
    const scrolled: string[] = [];
    vi.spyOn(HTMLElement.prototype, 'scrollIntoView').mockImplementation(function scrollIntoView(this: HTMLElement) {
      scrolled.push(this.id);
    });
    const top = document.getElementById('top')!;
    fireEvent.click(within(top).getByRole('link', { name: DOORS.student.who }));
    fireEvent.click(within(top).getByRole('link', { name: DOORS.teacher.who }));
    expect(scrolled).toEqual(['study', 'games']);
    // the next Tab goes on from that part, as after a plain anchor
    expect(document.activeElement).toBe(document.getElementById('games'));
  });

  it('on a thin connection shows the film’s last drawing and fetches the film only when asked', () => {
    vi.stubGlobal('navigator', Object.create(navigator, { connection: { value: { saveData: true } } }));
    renderLanding();
    const top = document.getElementById('top')!;
    expect(within(top).getByRole('img', { name: FILM.alt })).toHaveAttribute('src', LANDING_FILM_END);
    expect(top.querySelector('.fo')).toBeNull();
    fireEvent.click(within(top).getByRole('button', { name: FILM.watch }));
    expect(top.querySelector('.fo')).not.toBeNull();
  });

  it('takes the static first screen’s place and unhides the app', () => {
    const shell = document.createElement('div');
    shell.id = 'static-hero';
    document.body.appendChild(shell);
    renderLanding();
    expect(document.getElementById('static-hero')).toBeNull();
    expect(document.documentElement.classList.contains('sh-off')).toBe(true);
  });

  it('follows its inner links through the router', () => {
    renderLanding();
    const hero = screen.getByRole('heading', { level: 1 }).closest('section')!;
    fireEvent.click(within(hero).getAllByRole('link', { name: CTA.example })[0]);
    expect(screen.getByText('Адрес: /try')).toBeInTheDocument();
  });

  it('has its parts in order, headings one level under the headline: the games, the study, the constructor, the end', () => {
    renderLanding();
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent)).toEqual(
      [GAMES_SECTION.title(games.length), STUDY.title, BUILDER_SECTION.title, FINAL.title].map(bind),
    );
    for (const { title } of [STUDY.plan, STUDY.lecture, STUDY.oral]) expect(screen.getByRole('heading', { level: 3, name: bind(title) })).toBeInTheDocument();
    // the 48 s reel is no longer on the page
    expect(document.querySelector('.r3, .h3-reel-slot, .h3-reel-wait')).toBeNull();
  });

  it('brings the header with the menu and the button once the first screen has gone, and takes it away at the top', () => {
    vi.stubGlobal('IntersectionObserver', TopObserver);
    renderLanding();
    const bar = document.querySelector('.p3-bar')!;
    expect(bar).not.toHaveClass('is-past');
    scrollPast(true);
    expect(bar).toHaveClass('is-past');
    const nav = within(bar as HTMLElement).getByRole('navigation', { name: 'Главное меню' });
    for (const item of NAV) {
      expect(within(nav).getByRole('link', { name: item.label })).toHaveAttribute('href', `#${item.id}`);
      expect(document.getElementById(item.id), item.id).not.toBeNull();
    }
    expect(within(bar as HTMLElement).getByRole('link', { name: CTA.example })).toHaveAttribute('href', '/try');
    expect(within(bar as HTMLElement).getByRole('link', { name: CTA.signIn })).toHaveAttribute('href', '/login');
    scrollPast(false);
    expect(bar).not.toHaveClass('is-past');
  });

  it('plays one game on the stage, the projector and a pupil’s phone; a name in the row opens another', () => {
    renderLanding();
    const row = screen.getByRole('navigation', { name: GAMES_SECTION.pick });
    const field = document.getElementById('games')!;
    expect(within(row).getAllByRole('link').map((link) => link.textContent)).toEqual(games.map(({ name }) => bind(name)));
    for (const game of games) {
      fireEvent.click(within(row).getByRole('link', { name: bind(game.name) }));
      expect([...row.querySelectorAll('[aria-current]')].map((link) => link.textContent)).toEqual([bind(game.name)]);
      // the two recordings of this game alone, the projector said in words, the phone as decoration
      expect(within(field).getByRole('img', { name: game.alt }).querySelector('.fo-poster')).toHaveAttribute('src', game.wall.poster);
      expect([...field.querySelectorAll('.fo-poster')].map((img) => img.getAttribute('src'))).toEqual([game.wall.poster, game.phone.poster]);
      expect(field.querySelector('.p3-hand')).toHaveAttribute('aria-hidden', 'true');
      expect(field.querySelector('.p3-stage-say .is-open')).toHaveTextContent(game.rule);
      // the field stands on the recording's own colour
      expect(field.style.getPropertyValue('--field')).toBe(game.edge[0]);
    }
    expect(field.querySelectorAll('video')).toHaveLength(0);
  });

  it('a name pressed with the row already under the header moves nothing', () => {
    renderLanding();
    const scrolled = vi.spyOn(HTMLElement.prototype, 'scrollIntoView').mockReturnValue(undefined);
    const row = screen.getByRole('navigation', { name: GAMES_SECTION.pick });
    const field = document.getElementById('games')!;
    const at = (top: number) => vi.spyOn(field, 'getBoundingClientRect').mockReturnValue({ top } as DOMRect);
    at(600);
    fireEvent.click(within(row).getAllByRole('link')[1]);
    expect(scrolled).toHaveBeenCalledTimes(1);
    at(66);
    fireEvent.click(within(row).getAllByRole('link')[2]);
    expect(scrolled).toHaveBeenCalledTimes(1);
  });

  it('«Провести игру» makes a teacher’s account and then opens «Игры» with its «Начать игру»', () => {
    renderLanding();
    const link = screen.getByRole('link', { name: CTA.game });
    expect(link).toHaveAttribute('href', GAME_URL);
    expect(returnToFromSearch(GAME_URL.slice(GAME_URL.indexOf('?')))).toBe('/games');
    fireEvent.click(link);
    expect(screen.getByText('Адрес: /register')).toHaveAttribute('data-search', '?role=teacher&next=/games');
  });

  it('the recording has a button that stops it; with reduced motion it waits for a press', () => {
    renderLanding();
    const field = within(document.getElementById('games')!);
    fireEvent.click(field.getByRole('button', { name: GAMES_SECTION.stop }));
    expect(field.getByRole('button', { name: GAMES_SECTION.go })).toBeInTheDocument();
    cleanup();
    stubScreen(false, true);
    renderLanding();
    const still = within(document.getElementById('games')!);
    fireEvent.click(still.getByRole('button', { name: GAMES_SECTION.go }));
    expect(still.getByRole('button', { name: GAMES_SECTION.stop })).toBeInTheDocument();
  });

  it('shows the plan, the lecture and the oral exam as recordings of their own size, decoration their words explain', () => {
    renderLanding();
    const study = document.getElementById('study')!;
    const cuts = [LANDING_PLAN, LANDING_LECTURE_WIDE, LANDING_ORAL];
    expect([...study.querySelectorAll('.fo-poster')].map((img) => img.getAttribute('src'))).toEqual(cuts.map((cut) => cut.poster));
    [...study.querySelectorAll<HTMLElement>('.p3-shot-frame')].forEach((frame, at) => {
      expect(frame.style.aspectRatio).toBe(`${cuts[at].width} / ${cuts[at].height}`);
      expect(frame.querySelector('.fo')).toHaveAttribute('aria-hidden', 'true');
    });
    // nothing fetched or played while they are not near (the observer has not said so)
    expect(document.querySelectorAll('video')).toHaveLength(0);
  });

  it('takes the app’s phone layout of the lecture on a narrow screen, chosen once when the page opens', () => {
    const asked = stubScreen(true);
    renderLanding();
    expect(asked).toEqual(expect.arrayContaining([PHONE_QUERY, NARROW_QUERY]));
    expect(document.getElementById('study')!.dataset.cut).toBe('phone');
    expect(document.querySelector('.p3-shot--lecture .fo-poster')).toHaveAttribute('src', LANDING_LECTURE_PHONE.poster);
  });

  it('fetches no part of any video before the window’s load event; then the open game and the lecture’s one cut', () => {
    vi.stubGlobal('IntersectionObserver', SeenObserver);
    vi.spyOn(HTMLMediaElement.prototype, 'canPlayType').mockReturnValue('probably');
    const fetchMock = vi.fn(() => new Promise(() => undefined));
    vi.stubGlobal('fetch', fetchMock);
    const load = beforeLoad();
    renderLanding();
    // posters only: no film over its first drawing yet, nothing fetched
    expect(document.querySelector('.h3-film .fo')).toBeNull();
    expect(document.querySelectorAll('.fo').length).toBeGreaterThan(0);
    expect(fetchMock).not.toHaveBeenCalled();
    load();
    const fetched = fetchMock.mock.calls.map((call) => (call as unknown[])[0]);
    expect(fetched).toEqual(expect.arrayContaining([...LANDING_FILM_WIDE.parts, ...games[0].wall.parts, ...games[0].phone.parts, ...LANDING_ORAL.parts, ...LANDING_LECTURE_WIDE.parts]));
    for (const part of [...LANDING_LECTURE_PHONE.parts, ...games.slice(1).flatMap(({ wall, phone }) => [...wall.parts, ...phone.parts])]) expect(fetched).not.toContain(part);
  });

  it('ends on the example, with a quiet way to an account beside it', () => {
    renderLanding();
    const end = screen.getByRole('heading', { level: 2, name: bind(FINAL.title) }).closest('section')!;
    const links = within(end).getAllByRole('link');
    expect(links.map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
      [CTA.example, '/try'],
      [CTA.signUp, '/register'],
    ]);
    // one filled button on the screen: the header’s own goes away while the end is in view (home3.css .is-end)
    expect(end).toHaveAttribute('id', 'end');
  });

  it('takes the header’s blue button away while the end’s own is on the screen', () => {
    vi.stubGlobal('IntersectionObserver', SeenObserver);
    renderLanding();
    expect(document.querySelector('.p3-bar')).toHaveClass('is-end');
  });

  it('gives the browser’s bar the page’s paper, and the app’s canvas back on leaving', () => {
    const meta = document.createElement('meta');
    meta.name = 'theme-color';
    meta.content = '#f3f3f0';
    document.head.append(meta);
    const { unmount } = renderLanding();
    expect(meta.content).toBe('#fdfdfd');
    unmount();
    expect(meta.content).toBe('#f3f3f0');
    meta.remove();
  });

  it('offers «Собрать свой тест» beside the sample test: a teacher’s account, then the quick test (UX audit 21.10)', () => {
    renderLanding();
    expect(screen.getByRole('link', { name: CTA.test })).toHaveAttribute('href', SAMPLE_TEST_URL);
    expect(BUILD_URL).toBe('/register?role=teacher&next=/tests/quick');
    expect(returnToFromSearch(BUILD_URL.slice(BUILD_URL.indexOf('?')))).toBe('/tests/quick');
    expect(screen.getByRole('link', { name: CTA.build })).toHaveAttribute('href', BUILD_URL);
  });

  it('keeps its stylesheets light to paint: no blur, no backdrop filter, no drop shadow, the phone width the page’s', async () => {
    const fs = (await import(/* @vite-ignore */ NODE_FS)) as NodeFs;
    const dir = HERE.slice(0, HERE.lastIndexOf('/'));
    for (const name of ['home3.css', 'hero3.css']) {
      const css = fs.readFileSync(`${dir}/${name}`, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
      expect(css, name).not.toMatch(/filter|blur/);
      for (const shadow of css.match(/box-shadow:[^;}]*/g) ?? []) expect(shadow, `${name}: ${shadow}`).toMatch(/inset 0 0 0 1px/);
      expect(css, name).toContain(`max-width:${name === 'hero3.css' ? '' : ' '}640px`);
    }
    expect(PHONE_QUERY).toBe('(max-width: 640px)');
  });
});

describe('the session on the landing', () => {
  it('asks for the session when the visitor leaves the landing, not before', () => {
    auth.requestSession.mockClear();
    renderLanding();
    expect(auth.requestSession).not.toHaveBeenCalled();
    fireEvent.click(screen.getAllByRole('link', { name: CTA.signIn })[0]);
    expect(screen.getByText('Адрес: /login')).toBeInTheDocument();
    expect(auth.requestSession).toHaveBeenCalledTimes(1);
  });
});
