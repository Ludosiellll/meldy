import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import HeroFilm, { FIRST_CUT, LAST_SCENE, floorAt } from './HeroFilm';
import { FILM } from './copy3';

/* The film's one button: it says what a press does now, by what the video itself is doing. */

const ownCreate = Object.getOwnPropertyDescriptor(URL, 'createObjectURL');
let reduce = false;
let refuse = false;

/** jsdom plays nothing: the stubs set the properties and send the events a browser would. */
function set(el: HTMLMediaElement, paused: boolean, ended: boolean) {
  Object.defineProperty(el, 'paused', { configurable: true, value: paused });
  Object.defineProperty(el, 'ended', { configurable: true, value: ended });
}

beforeEach(() => {
  reduce = false;
  refuse = false;
  vi.stubGlobal('IntersectionObserver', undefined);
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: reduce && query.includes('reduced-motion'), media: query, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, headers: new Headers({ 'content-type': 'application/octet-stream' }), blob: async () => new Blob(['x']) })));
  vi.spyOn(HTMLMediaElement.prototype, 'canPlayType').mockReturnValue('probably');
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(function (this: HTMLMediaElement) {
    if (refuse) return Promise.reject(new Error('NotAllowedError'));
    set(this, false, false);
    queueMicrotask(() => fireEvent.playing(this)); // later, as a browser does
    return Promise.resolve();
  });
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(function (this: HTMLMediaElement) {
    set(this, true, false);
    queueMicrotask(() => fireEvent.pause(this));
  });
  Object.defineProperty(URL, 'createObjectURL', { configurable: true, writable: true, value: () => 'blob:film' });
});
afterEach(() => {
  cleanup();
  if (ownCreate) Object.defineProperty(URL, 'createObjectURL', ownCreate);
  else delete (URL as { createObjectURL?: unknown }).createObjectURL;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const video = () => document.querySelector('video');
const button = (name: string) => screen.findByRole('button', { name });

describe('HeroFilm', () => {
  it('names the floor the page goes on with: the desk’s, none in the middle scenes, the last drawing’s', () => {
    expect([0, FIRST_CUT - 0.01].map(floorAt)).toEqual(['start', 'start']);
    expect([FIRST_CUT, 10, LAST_SCENE - 0.01].map(floorAt)).toEqual(['none', 'none', 'none']);
    expect([LAST_SCENE, 23.6].map(floorAt)).toEqual(['end', 'end']);
  });

  it('says the floor as the film goes', async () => {
    const onFloor = vi.fn();
    render(<HeroFilm phone={false} thin={false} onFloor={onFloor} />);
    await button(FILM.stop);
    for (const at of [1, 6, 20]) {
      Object.defineProperty(video()!, 'currentTime', { configurable: true, value: at });
      fireEvent.timeUpdate(video()!);
    }
    await waitFor(() => expect(onFloor).toHaveBeenLastCalledWith('end'));
    expect(onFloor.mock.calls.map(([floor]) => floor)).toEqual(expect.arrayContaining(['start', 'none', 'end']));
  });

  it('starts by itself; the button stops it, lets it go on and shows it again', async () => {
    render(<HeroFilm phone={false} thin={false} />);
    fireEvent.click(await button(FILM.stop));
    fireEvent.click(await button(FILM.go));
    await button(FILM.stop);
    act(() => {
      set(video()!, true, true);
      fireEvent.ended(video()!);
    });
    fireEvent.click(await button(FILM.again));
    await button(FILM.stop);
  });

  it('with reduced motion waits for a press', async () => {
    reduce = true;
    render(<HeroFilm phone={false} thin={false} />);
    expect(document.querySelector('.fo')).toBeNull();
    fireEvent.click(await button(FILM.watch));
    await waitFor(() => expect(video()).not.toBeNull());
    await button(FILM.stop);
  });

  it('offers to watch when the browser refuses to start it, and starts it on the press', async () => {
    refuse = true;
    render(<HeroFilm phone thin={false} />);
    await waitFor(() => expect(video()).not.toBeNull());
    refuse = false;
    fireEvent.click(await button(FILM.watch));
    await button(FILM.stop);
  });
});
