import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import indexHtml from '../../../index.html?raw';
import themeInit from '../../../public/theme-init.js?raw';
import HeroTop from './HeroTop';
import { LANDING_FILM_END, LANDING_FILM_PHONE, LANDING_FILM_WIDE } from '../../lib/footage';
import { CTA, DOORS, FILM, HEADLINE, bind } from './copy3';
import { landingGames } from './games';

interface NodeFs {
  readFileSync(path: string, encoding: 'utf8'): string;
}
// A specifier TypeScript does not resolve: the project has no Node types, and the test only runs in Node.
const NODE_FS: string = 'node:fs';
const HERE = decodeURIComponent(import.meta.url.replace(/^file:\/\//, ''));

/** The first screen's stylesheet as text (a CSS import gives no text under the test runner, `?raw` included). */
async function heroCss(): Promise<string> {
  const fs = (await import(/* @vite-ignore */ NODE_FS)) as NodeFs;
  return fs.readFileSync(HERE.slice(0, HERE.lastIndexOf('/')) + '/hero3.css', 'utf8');
}

/** The static first screen in index.html, between its own div and #root. */
function staticHero(): string {
  const match = indexHtml.match(/<div id="static-hero" class="h3">([\s\S]*?)<\/div>\n\s*<div id="root"><\/div>/);
  expect(match, 'index.html has no #static-hero before #root').toBeTruthy();
  return match![1];
}

describe('the static first screen (index.html #static-hero)', () => {
  it('is the React first screen as plain HTML, so the page takes its place without a change', () => {
    const markup = renderToStaticMarkup(<HeroTop />);
    // When this fails, copy `markup` into index.html's #static-hero (the landing's words or markup changed).
    expect(staticHero()).toBe(markup);
  });

  it('carries hero3.css inline, the same rules', async () => {
    const inline = indexHtml.match(/<style id="hero3-css">\n([\s\S]*?)\n\s*<\/style>/)?.[1] ?? '';
    expect(inline.trim()).toBe((await heroCss()).trim());
  });

  it('is hidden off «/» and for a signed-in visitor before any app script (theme-init.js sets sh-off)', async () => {
    expect(await heroCss()).toContain('.sh-off #static-hero{display:none}');
    expect(themeInit).toContain("window.location.pathname !== '/'");
    expect(themeInit).toMatch(/sb-\.\+-auth-token/);
    expect(themeInit).toContain("classList.add('sh-off')");
  });

  it('is light: one picture, no video, and nothing of the recordings below', () => {
    const html = staticHero();
    expect(html.match(/<img/g)).toHaveLength(1);
    expect(html).not.toMatch(/<video|<button/);
    for (const { wall, phone } of landingGames()) for (const cut of [wall, phone]) expect(html).not.toContain(cut.poster);
    expect(indexHtml).not.toMatch(/reel/i);
  });

  it('names the games of games.ts in a row of plain links, the first one open, on its recording’s own colour', () => {
    const html = staticHero();
    const [first] = landingGames();
    const row = html.match(/<nav class="h3-names"[^>]*>([\s\S]*?)<\/nav>/)?.[1] ?? '';
    expect([...row.matchAll(/<a href="#games" data-game="([a-z]+)"( aria-current="true")?>([^<]*)<\/a>/g)].map((match) => [match[1], Boolean(match[2]), match[3]])).toEqual(
      landingGames().map(({ id, name }) => [id, id === first.id, bind(name)]),
    );
    expect(html).toContain(`<div id="games" class="h3-games" data-ink="${first.ink}" style="--field:${first.edge[0]}">`);
  });

  it('has two doors, each with its own sign-up, and no menu', () => {
    const html = staticHero();
    for (const door of [DOORS.student, DOORS.teacher]) {
      expect(html).toContain(`<a class="h3-door" href="${door.to}">${door.who}<svg`);
      expect(html).toContain(`<a class="h3-link" href="${door.signUpUrl}" aria-label="${door.signUpLabel}">${door.signUp}</a>`);
    }
    expect(html.match(/<nav/g)).toHaveLength(1);
    // the one filled button
    expect(html.match(/h3-btn/g)).toHaveLength(2);
    expect(html).toContain(`<a class="h3-btn h3-btn--blue" href="/try">${CTA.example}</a>`);
  });

  it('opens on the film’s first drawing at the film’s own size, the last one with reduced motion, the headline in view', async () => {
    const html = staticHero();
    const film = html.match(/<div class="h3-film">([\s\S]*?)<\/div>/)?.[1] ?? '';
    expect(film).toContain(`<source media="(prefers-reduced-motion: reduce)" srcSet="${LANDING_FILM_END}"/>`);
    expect(film).toContain(`<source media="(max-width: 640px)" srcSet="${LANDING_FILM_PHONE.poster}"/>`);
    expect(film.indexOf('reduced-motion')).toBeLessThan(film.indexOf('max-width'));
    expect(film).toContain(`src="${LANDING_FILM_WIDE.poster}" alt="${FILM.alt}" width="${LANDING_FILM_WIDE.width}" height="${LANDING_FILM_WIDE.height}"`);
    expect(html).toContain(`class="h3-h1">${bind(HEADLINE)}</h1>`);
    expect(await heroCss()).not.toMatch(/clip-path/);
    // where the page asks for the last drawing, it is the only picture
    const end = renderToStaticMarkup(<HeroTop filmEnd />);
    expect(end).toContain(`src="${LANDING_FILM_END}"`);
    expect(end).not.toContain('<source');
  });

  it('lets the film reach the row below in the scenes that are black to their foot (HeroFilm floorAt: none)', async () => {
    const css = await heroCss();
    // the doors' air is a strip of white under the film: the middle scenes cover it, never by growing to the left
    expect(css).toContain('height:calc(var(--h3-fh) + var(--ext))');
    expect(css).toContain('.h3-sheet[data-floor=none] .h3-film>.fo{bottom:calc(var(--ext)*-1)}');
    expect(css).toContain('.h3-sheet[data-floor=none] .fo-video{object-fit:cover}');
  });

  it('has no shadow, blur or backdrop filter in the first screen’s styles', async () => {
    expect((await heroCss()).replace(/\/\*[\s\S]*?\*\//g, '')).not.toMatch(/box-shadow:(?!inset 0 0 0 1px)|filter|blur/);
  });

  it('works without the app: real links to the example, the game by its code, sign-in and sign-up', () => {
    const html = staticHero();
    for (const href of ['/try', '/play', '/login', '/register?role=student', '/register?role=teacher', '#study', '#games']) {
      expect(html).toContain(`href="${href}"`);
    }
  });
});
