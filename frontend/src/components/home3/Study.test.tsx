import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import Study from './Study';
import { STUDY } from './copy3';
import { LANDING_ORAL_STEPS } from '../../lib/footage';

/* The oral exam on the phone: the line of the step that plays is lit (owner 19.11: the phone played with no word of what
   happens on it). */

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

beforeEach(() => {
  vi.stubGlobal('IntersectionObserver', SeenObserver);
  vi.stubGlobal('matchMedia', vi.fn((query: string) => ({ matches: false, media: query, addEventListener: vi.fn(), removeEventListener: vi.fn() })));
  vi.spyOn(HTMLMediaElement.prototype, 'canPlayType').mockReturnValue('probably');
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockReturnValue(undefined);
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, headers: new Headers({ 'content-type': 'application/octet-stream' }), blob: async () => new Blob(['x']) })));
  Object.defineProperty(URL, 'createObjectURL', { configurable: true, writable: true, value: () => 'blob:clip' });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  delete (URL as { createObjectURL?: unknown }).createObjectURL;
});

const lit = () => [...document.querySelectorAll('.p3-steps li')].map((item) => item.hasAttribute('data-on'));

describe('the student’s part: the steps of an answer aloud', () => {
  it('names all four steps and marks the first until the phone plays', () => {
    render(<Study narrow={false} still />);
    expect(screen.getAllByRole('listitem').map((item) => item.textContent!.replace(/\u00a0/g, ' '))).toEqual(STUDY.oral.steps.map((step) => step.replace(/\u00a0/g, ' ')));
    expect(lit()).toEqual([true, false, false, false]);
  });

  it('marks the step the phone plays, one at a time', async () => {
    render(<Study narrow={false} still={undefined} />);
    const video = await waitFor(() => {
      const el = document.querySelector<HTMLVideoElement>('.p3-shot--oral video');
      expect(el).not.toBeNull();
      return el!;
    });
    LANDING_ORAL_STEPS.forEach((from, step) => {
      video.currentTime = from + 0.1;
      fireEvent.timeUpdate(video);
      expect(lit()).toEqual([0, 1, 2, 3].map((n) => n === step));
    });
  });
});
