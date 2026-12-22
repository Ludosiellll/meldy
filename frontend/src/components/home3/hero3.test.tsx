import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import indexHtml from '../../../index.html?raw';
import themeInit from '../../../public/theme-init.js?raw';
import HeroTop from './HeroTop';
import { LANDING_FILM_END, LANDING_FILM_PHONE, LANDING_FILM_WIDE, LANDING_ORAL, STAND_RUN } from '../../lib/footage';
import { FILM, HEADLINE, TILES, bind } from './copy3';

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

  it('shows the blue tile’s phone as its poster, an <img> of the video’s own size: no video, nothing moves when it comes', () => {
    const html = staticHero();
    expect(html).toContain(`<h3 class="h3-oral-h">${bind(TILES.oral)}</h3>`);
    const img = html.match(/<img class="h3-oral-poster"[^>]*>/)?.[0] ?? '';
    expect(img).toContain(`src="${LANDING_ORAL.poster}"`);
    expect(img).toContain(`width="${LANDING_ORAL.width}"`);
    expect(img).toContain(`height="${LANDING_ORAL.height}"`);
    expect(img).toContain('alt=""');
    expect(img).not.toContain('loading="lazy"');
    // the phone is decoration (the tile's heading says what it shows), and the 48 s reel is no longer on the page
    expect(html).toContain(`<div class="h3-oral-phone" aria-hidden="true" style="--oral-ar:${LANDING_ORAL.width} / ${LANDING_ORAL.height}"><img`);
    // the teacher's door: the game on the projector, a poster of the video's own size too
    const proj = html.match(/<img class="h3-proj-poster"[^>]*>/)?.[0] ?? '';
    expect(proj).toContain(`src="${STAND_RUN.poster}"`);
    expect(proj).toContain(`width="${STAND_RUN.width}"`);
    expect(proj).toContain(`height="${STAND_RUN.height}"`);
    expect(proj).not.toContain('loading="lazy"');
    expect(html).not.toMatch(/<video|h3-reel/);
    expect(indexHtml).not.toMatch(/reel/i);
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

  it('has no shadow, blur or backdrop filter in the first screen’s styles', async () => {
    expect((await heroCss()).replace(/\/\*[\s\S]*?\*\//g, '')).not.toMatch(/box-shadow:(?!inset 0 0 0 1px)|filter|blur/);
  });

  it('works without the app: real links to the example, the test, sign-in and sign-up', () => {
    const html = staticHero();
    for (const href of ['/try', '/k/kb0dxmwb21fb', '/login', '/register', '/register?role=student', '/register?role=teacher', '#student', '#teacher']) {
      expect(html).toContain(`href="${href}"`);
    }
  });
});
