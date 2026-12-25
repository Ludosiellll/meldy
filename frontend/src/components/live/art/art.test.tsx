import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { BODIES, COLOURS, HATS, LOCKED } from '../../../lib/live/rules';
import { clothesHex, COLOUR_OPTIONS, HAT_OPTIONS } from '../../../lib/live/three/look';
import { bossPoseUrl, heroPoseUrl, iceUrl } from '../../../lib/live/three/poses';
import type { Look } from '../../../lib/live/types';
import { Boss } from './Boss';
import { BUST_MAX, Character } from './Character';
import LiveArtPreview from './LiveArtPreview';

// Vitest turns every CSS import into an empty module (`?raw` too): the stylesheet is read from disk
// (the pattern of components/resultsPanelLayout.test.ts; the project has no Node types).
const NODE_FS: string = 'node:fs';
const HERE = decodeURIComponent(import.meta.url.replace(/^file:\/\//, ''));
const readCss = async (): Promise<string> =>
  ((await import(/* @vite-ignore */ NODE_FS)) as { readFileSync(p: string, e: 'utf8'): string }).readFileSync(`${HERE.slice(0, HERE.lastIndexOf('/'))}/live-art.css`, 'utf8');

const pictures = (root: HTMLElement) => [...root.querySelectorAll<HTMLElement>('.lv-hero')].map((e) => e.style.getPropertyValue('--pic'));
const layers = (root: HTMLElement) => [...root.querySelectorAll<HTMLImageElement>('.lv-boss__layer:not(.lv-boss__flash)')].map((e) => cssUrl(e.getAttribute('src')!));
const cssUrl = (url: string) => `url("${url}")`;

describe('live art', () => {
  it('shows every body and hat as its own 3D picture, the clothes in the colour of the look, the eyes left out', () => {
    for (const body of BODIES)
      for (const hat of HATS) {
        const { container, unmount } = render(<Character look={{ body, colour: 'orange', eyes: 'glasses', hat }} size={64} />);
        expect(pictures(container)).toEqual([cssUrl(heroPoseUrl(body, hat, 'idle'))]);
        expect(container.querySelector<HTMLElement>('.lv-hero')!.style.getPropertyValue('--clothes')).toBe(clothesHex('orange'));
        unmount();
      }
    expect(new Set(BODIES.flatMap((b) => HATS.map((h) => heroPoseUrl(b, h, 'idle')))).size).toBe(BODIES.length * HATS.length);
  });

  it('has a picture for each expression; the ice is asked for with the first freeze only', () => {
    const look: Look = { body: 'square', colour: 'blue', eyes: 'dots', hat: 'none' };
    for (const [face, pose] of [['idle', 'idle'], ['happy', 'happy'], ['hurt', 'hurt'], ['frozen', 'idle']] as const) {
      const { container, unmount } = render(<Character look={look} size={64} face={face} />);
      expect(pictures(container)).toEqual([cssUrl(heroPoseUrl('square', 'none', pose))]);
      expect(container.querySelector<HTMLElement>('.lv-char__ice')!.style.backgroundImage).toBe('');
      unmount();
    }
    const { container, rerender } = render(<Character look={look} size={64} frozen />);
    const ice = () => container.querySelector<HTMLElement>('.lv-char__ice')!.style.backgroundImage;
    expect(ice()).toBe(cssUrl(iceUrl()));
    rerender(<Character look={look} size={64} />);
    expect(ice()).toBe(cssUrl(iceUrl()));
  });

  it('a hop and a cheer have the leap over the hero on the ground; small sizes show the head and the shoulders', () => {
    const look: Look = { body: 'bean', colour: 'teal', eyes: 'dots', hat: 'cap' };
    const { container, rerender } = render(<Character look={look} size={BUST_MAX} move="cheer" face="happy" />);
    expect(pictures(container)).toEqual([cssUrl(heroPoseUrl('bean', 'cap', 'happy')), cssUrl(heroPoseUrl('bean', 'cap', 'leap'))]);
    expect(container.firstElementChild).toHaveAttribute('data-crop', 'bust');
    rerender(<Character look={look} size={BUST_MAX + 1} />);
    expect(container.firstElementChild).not.toHaveAttribute('data-crop');
    expect(pictures(container)).toHaveLength(1);
  });

  it('a look saved with an unknown part still has a hero', () => {
    const { container } = render(<Character look={{ body: 'gone', colour: 'gone', eyes: 'gone', hat: 'tophat' } as unknown as Look} size={64} />);
    expect(pictures(container)).toEqual([cssUrl(heroPoseUrl('square', 'none', 'idle'))]);
    expect(container.querySelector<HTMLElement>('.lv-hero')!.style.getPropertyValue('--clothes')).toBe(clothesHex('blue'));
  });

  it('switches the expression and the ice by attributes, names the character for screen readers', () => {
    render(<Character look={{ body: 'round', colour: 'blue', eyes: 'dots', hat: 'none' }} size={58} frozen name="Дима" />);
    const el = screen.getByRole('img', { name: 'Дима' });
    expect(el).toHaveAttribute('data-face', 'frozen');
    expect(el).toHaveAttribute('data-frozen', 'true');
    expect(el.querySelector('.lv-move-idle')).not.toBeNull();
  });

  it('a long name stays one line within its width, the full name in its title', async () => {
    render(<Character look={{ body: 'round', colour: 'blue', eyes: 'dots', hat: 'none' }} size={58} name="Катя Смирнова-Остроумова" />);
    const label = screen.getByText('Катя Смирнова-Остроумова');
    expect(label).toHaveAttribute('title', 'Катя Смирнова-Остроумова');
    const rule = /\.lv-char__name \{([^}]*)\}/.exec(await readCss())![1];
    expect(rule).toMatch(/max-width:/);
    expect(rule).toMatch(/text-overflow: ellipsis/);
    expect(rule).toMatch(/overflow: hidden/);
  });

  it('marks the locked parts the contract names, and only them', () => {
    const lockedColours = COLOURS.filter((c) => COLOUR_OPTIONS.find((o) => o.id === c)!.lock);
    const lockedHats = HATS.filter((h) => HAT_OPTIONS.find((o) => o.id === h)!.lock);
    expect([...lockedColours, ...lockedHats].sort()).toEqual([...LOCKED].sort());
  });

  it('draws the boss the game has, a pose for each phase, the hit, the roar and the fall', () => {
    const drawn = (props: Partial<Parameters<typeof Boss>[0]>) => {
      const { container, unmount } = render(<Boss size={300} phase={0} {...props} />);
      const out = layers(container);
      unmount();
      return out;
    };
    expect(drawn({})).toEqual([cssUrl(bossPoseUrl('clock', 'calm'))]);
    expect(drawn({ kind: 'skeleton', phase: 1 })).toEqual([cssUrl(bossPoseUrl('skeleton', 'angry'))]);
    expect(drawn({ phase: 2 })).toEqual([cssUrl(bossPoseUrl('clock', 'furious'))]);
    expect(drawn({ phase: 1, hurt: true })).toEqual([cssUrl(bossPoseUrl('clock', 'hurt'))]);
    expect(drawn({ move: 'roar' })).toEqual([cssUrl(bossPoseUrl('clock', 'roar'))]);
    expect(drawn({ phase: 2, move: 'down' })).toEqual([cssUrl(bossPoseUrl('clock', 'down'))]);
    expect(drawn({ phase: 2, move: 'fall' })).toEqual(['hurt', 'tip', 'down'].map((p) => cssUrl(bossPoseUrl('clock', p as 'hurt'))));
  });

  it('the preview page renders every part', () => {
    render(<LiveArtPreview />);
    expect(screen.getByRole('heading', { name: 'Живая игра: персонажи и монстр' })).toBeInTheDocument();
    expect(screen.getAllByRole('img', { name: 'Дедлайн' })).toHaveLength(4);
  });

  it('animates only transform and opacity', async () => {
    const css = await readCss();
    const frames = css.match(/@keyframes[^{]+\{([\s\S]*?\}\s*)\}/g) ?? [];
    expect(frames.length).toBeGreaterThan(5);
    for (const block of frames) {
      const props = [...block.matchAll(/([a-z-]+)\s*:/g)].map((m) => m[1]);
      expect(props.every((p) => p === 'transform' || p === 'opacity')).toBe(true);
    }
    const transitions = [...css.matchAll(/transition:\s*([^;]+);/g)].map((m) => m[1]);
    for (const raw of transitions) {
      const t = raw.replace(/\([^)]*\)/g, '').replace(/!important/g, '').trim();
      expect(t === 'none' || t.split(',').every((part) => /^(opacity|transform)\b/.test(part.trim()))).toBe(true);
    }
    expect(css).toMatch(/prefers-reduced-motion: reduce/);
  });
});
