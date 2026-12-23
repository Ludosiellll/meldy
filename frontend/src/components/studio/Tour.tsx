import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { getProfile, markOnboardingTourSeen } from '../../api/social';
import type { CanvasStore } from './canvasStore';
import { STUDIO } from './copyStudio';
import { tourClipFits } from './phone';
import { apart, boxAt, buttonSpot, columnWidth, pageSpot, seen, type Box, type Size } from './tourPlace';
import TourClip from '../clips/TourClip';

/**
 * The first visit's tour (spec §47.6 «При первом входе — короткое знакомство»): editing in place, «/», «Посмотреть как
 * участник». A small card beside what it talks about; it never takes the focus and never covers the field being typed
 * in (the page works under it), «Пропустить» ends it. Its first step plays the clip «Свой тест» from the studio on
 * (components/clips: the studio's first-use tip is the tour itself).
 *
 * UX audit of 21.10: the tour comes once the page has its first block (StudioPage, useStudioTour), not over the empty
 * page's starters; a computer leaves out «Блоки», whose words the palette's own line already says; the clip no longer
 * opens with «Новый тест», which is behind the author already; seen once per user — on this device and in the profile
 * (`onboarding_status.studio_tour`), as the first-use tips are.
 *
 * On a phone (phone audit of 19.10: the card took 459 of 667 px, showed the computer's studio and said «Перетащите
 * «Заголовок» на страницу»): no clip below 480 px or on a low screen (tourClipFits), the phone's own words for «Блоки»
 * (its palette is a sheet behind the bottom bar) and for the settings, one counter (the clip's own is hidden,
 * studio.css), and the card scrolls inside itself when the screen is lower than it.
 *
 * The card never lies on the block being made (tourPlace.ts): without room for it on the page it leaves out the clip,
 * and without room for the words alone it stands over the column of blocks, left of the page. A phone has no such column:
 * there the card waits unseen until the block is let go.
 */

export const tourKey = (userId: string) => `meldy_studio_tour:${userId}`;
/** The profile's `onboarding_status` key. */
export const TOUR_PROFILE_KEY = 'studio_tour';

export function tourSeen(userId: string): boolean {
  try {
    return window.localStorage.getItem(tourKey(userId)) === '1';
  } catch {
    return true;
  }
}

function rememberHere(userId: string) {
  try {
    window.localStorage.setItem(tourKey(userId), '1');
  } catch {
    // Private mode: the profile still remembers it.
  }
}

function markSeen(userId: string) {
  rememberHere(userId);
  void Promise.resolve()
    .then(() => markOnboardingTourSeen(userId, TOUR_PROFILE_KEY))
    .catch(() => undefined);
}

/**
 * Whether the tour is due: `ready` (the page has its first block), and neither this device nor the profile says it was
 * seen. The profile is read once; while it is unread, or cannot be read, nothing is shown (as with the tips).
 */
export function useStudioTour(userId: string | null | undefined, ready: boolean): boolean {
  const [due, setDue] = useState(false);
  const asked = useRef<string | null>(null);
  useEffect(() => {
    if (!ready || !userId || asked.current === userId || tourSeen(userId)) return undefined;
    asked.current = userId;
    let live = true;
    void Promise.resolve()
      .then(() => getProfile(userId))
      .then(
        (row) => {
          if (!live || !row) return;
          if (row.onboarding_status?.[TOUR_PROFILE_KEY]) rememberHere(userId);
          else setDue(true);
        },
        () => undefined,
      );
    return () => {
      live = false;
    };
  }, [ready, userId]);
  return due;
}

type Step = { title: string; text: string };
/** What each step points at: the palette, the page, «Посмотреть как участник». */
type Anchor = 'palette' | 'canvas' | 'preview';

const ANCHORS: Record<Anchor, string> = {
  palette: '[data-tour="palette"], [data-tour="palette-phone"]',
  canvas: '[data-tour="canvas"]',
  preview: '[data-tour="preview"]',
};

/** The steps: a computer without «Блоки» (the palette says it), a phone with its own «Блоки» and settings. */
export function tourSteps(phone: boolean): Array<{ step: Step; anchor: Anchor }> {
  const [, edit, slash, preview] = STUDIO.tour;
  if (phone) {
    return [
      { step: STUDIO.tourPhoneFirst, anchor: 'palette' },
      { step: STUDIO.tourPhoneEdit, anchor: 'canvas' },
      { step: slash, anchor: 'canvas' },
      { step: preview, anchor: 'preview' },
    ];
  }
  return [
    { step: edit, anchor: 'canvas' },
    { step: slash, anchor: 'canvas' },
    { step: preview, anchor: 'preview' },
  ];
}

const viewSize = (): Size => ({ width: window.innerWidth || 1024, height: window.innerHeight || 768 });
const boxOf = (selector: string): Box | null => {
  const rect = document.querySelector<HTMLElement>(selector)?.getBoundingClientRect();
  return rect ? { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom } : null;
};

/** The page as it is seen: a phone's bottom bar lies over its end. */
function pageBox(): Box | null {
  const page = boxOf(ANCHORS.canvas);
  const bar = boxOf('[data-tour="palette-phone"]');
  return page && bar ? { ...page, bottom: Math.min(page.bottom, bar.top) } : page;
}

/** How much of the card is shown: with its clip, its words alone, the words in a card as narrow as the blocks' column. */
type Form = 'clip' | 'words' | 'column';
const formFor = (step: number): Form => {
  const view = viewSize();
  return step === 0 && tourClipFits(view.width, view.height) ? 'clip' : 'words';
};

interface Place {
  left: number;
  side: 'right' | 'below' | 'above' | 'inside' | 'column';
  /** The column's card stands on the screen's lower edge instead: its height follows its width. */
  top?: number;
  bottom?: number;
  width?: number;
  arrow?: number;
}
const samePlace = (a: Place | null, b: Place | null) =>
  a !== null && b !== null && a.left === b.left && a.side === b.side && a.top === b.top && a.bottom === b.bottom && a.width === b.width && a.arrow === b.arrow;

export default function Tour({ userId, phone = false, store, onDone }: { userId: string; phone?: boolean; store: CanvasStore; onDone: () => void }) {
  const [step, setStep] = useState(0);
  const boxRef = useRef<HTMLDivElement>(null);
  /** Null: not measured yet, or no room beside the block — the card is there, unseen. */
  const [place, setPlace] = useState<Place | null>(null);
  const [form, setForm] = useState<Form>(() => formFor(0));
  const [round, setRound] = useState(0);
  const steps = tourSteps(phone);
  const last = step === steps.length - 1;
  const anchorKind = steps[step].anchor;

  const finish = () => {
    markSeen(userId);
    onDone();
  };

  /** A step from the start: measured at its own width again, before it is painted. */
  const go = (next: number) => {
    setStep(next);
    setForm(formFor(next));
    setPlace(null);
    setRound((n) => n + 1);
  };
  const goRef = useRef(go);
  goRef.current = go;

  useLayoutEffect(() => {
    const put = (next: Place | null) => setPlace((current) => (samePlace(current, next) ? current : next));
    const measure = () => {
      const view = viewSize();
      const rect = boxRef.current?.getBoundingClientRect();
      const card = { width: rect?.width || 320, height: rect?.height || 180 };
      const anchor = boxOf(ANCHORS[anchorKind]);
      if (!anchor) {
        put({ top: Math.max(16, view.height - card.height - 24), left: Math.max(16, (view.width - card.width) / 2), side: 'inside' });
        return;
      }
      const page = pageBox();
      const chosen = boxOf('.st-block[data-selected]');
      const block = page && chosen ? seen(chosen, page) : null;
      const above = { top: Math.max(16, anchor.top - card.height - 14), left: Math.min(Math.max(16, anchor.left), view.width - card.width - 16) };
      const below = buttonSpot(anchor, card, block, view);
      if (anchor.top > view.height * 0.6 && apart(boxAt(above, card), block)) {
        // An anchor low on the screen (a phone's bar): the card stands above it.
        put({ ...above, side: 'above' });
      } else if (anchorKind === 'palette' && anchor.right + card.width + 24 < view.width) {
        put({ top: Math.min(Math.max(16, anchor.top + 64), view.height - card.height - 16), left: anchor.right + 16, side: 'right' });
      } else if (anchorKind === 'preview' && apart(boxAt(below, card), block)) {
        put({ ...below, side: 'below' });
      } else if (page) {
        if (form === 'column') {
          const width = block ? columnWidth(block) : null;
          put(width === null ? null : { left: 16, bottom: 16, side: 'column', width });
          return;
        }
        const spot = pageSpot(page, card, block, view);
        if (spot) put({ ...spot, side: 'inside' });
        else setForm(form === 'clip' ? 'words' : 'column');
      }
    };
    measure();
    // The block chosen, grown or scrolled under the card: the card gives way, and otherwise stays where it is.
    let frame = 0;
    const look = () => {
      frame = 0;
      const page = pageBox();
      const chosen = boxOf('.st-block[data-selected]');
      const card = boxRef.current?.getBoundingClientRect();
      if (card && page && chosen && !apart(card, seen(chosen, page))) measure();
    };
    const later = () => {
      if (frame === 0) frame = window.requestAnimationFrame(look);
    };
    const again = () => goRef.current(step);
    let chosen = store.get().selected;
    const choice = () => {
      if (store.get().selected === chosen) return;
      chosen = store.get().selected;
      if (boxRef.current?.style.visibility === 'hidden') again();
      else later();
    };
    const page = document.querySelector<HTMLElement>(`${ANCHORS.canvas} > *`);
    const sizes = page && typeof ResizeObserver === 'function' ? new ResizeObserver(later) : null;
    if (page) sizes?.observe(page);
    const stop = store.subscribe(choice);
    window.addEventListener('resize', again);
    document.addEventListener('scroll', later, { capture: true, passive: true });
    return () => {
      window.cancelAnimationFrame(frame);
      sizes?.disconnect();
      stop();
      window.removeEventListener('resize', again);
      document.removeEventListener('scroll', later, { capture: true });
    };
  }, [step, form, round, anchorKind, store]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && boxRef.current?.contains(document.activeElement)) finish();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const card = steps[step].step;
  return createPortal(
    <div
      ref={boxRef}
      className="st-tour"
      role="dialog"
      aria-modal="false"
      aria-label={STUDIO.tourLabel}
      data-side={place?.side}
      style={place ? { top: place.top, bottom: place.bottom, left: place.left, width: place.width, ...(place.arrow === undefined ? {} : { ['--st-arrow' as string]: `${place.arrow}px` }) } : { visibility: 'hidden', top: 0, left: 0 }}
    >
      <div className="st-tour-in">
        {form === 'clip' ? <TourClip /> : null}
        <p className="st-tour-step">{STUDIO.tourStep(step + 1, steps.length)}</p>
        <h2 className="st-tour-title">{card.title}</h2>
        <p className="st-tour-text">{card.text}</p>
        <div className="st-tour-acts">
          <button type="button" className="st-pill st-pill-dark" onClick={() => (last ? finish() : go(step + 1))}>
            {last ? STUDIO.tourDone : STUDIO.tourNext}
          </button>
          {last ? null : (
            <button type="button" className="sf-link" data-muted="" onClick={finish}>
              {STUDIO.tourSkip}
            </button>
          )}
          <span className="st-tour-dots" aria-hidden="true">
            {steps.map((_, at) => (
              <span key={at} data-on={at === step ? '' : undefined} />
            ))}
          </span>
        </div>
      </div>
    </div>,
    document.body,
  );
}
