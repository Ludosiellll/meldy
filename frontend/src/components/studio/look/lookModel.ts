/**
 * «Оформление» without a screen: the colour, the background, the messages after the test and what of all this the live
 * page beside the settings shows. The page is TestDoc as it was; nothing here is a new setting.
 */
import { ACCENTS, hexRgb, isHex, mix, readableAccent, rgbHex, SURFACES } from '../../../lib/studio/contrast';
import { sameValue, urlOk } from '../../../lib/studio/doc';
import { DOC_MAX_BANDS, type DocTheme, type QuestionBlock, type ResultBand, type TestDoc } from '../../../types/testDoc';
import type { QuizAccent } from '../../../types/quiz';
import type { SheetPage } from '../../../types/sheet';
import { STUDIO } from '../copyStudio';
import { bandFor, gradeDoc, stepsOf, visibleBlocks, type Answers, type DocItem, type DocResultView } from '../docRun';

// ─────────────────────────────────────────────── the colour and the background

/** «#abc», «abc», «#AABBCC» or «aabbcc» as the page keeps a colour (#rrggbb, lower case); anything else is null. */
export function hexOf(raw: string): string | null {
  const text = raw.trim();
  return isHex(text) ? rgbHex(hexRgb(text)) : null;
}
/** A first own background: the accent, light in the light theme and deep in the dark one (the author's screen). */
export function firstColor(fill: string, dark: boolean): string {
  return dark ? mix(fill, SURFACES.dark.canvas, 0.32) : mix(fill, '#ffffff', 0.16);
}
export const ownAccent = (theme: DocTheme): string | null => (typeof theme.accent === 'string' ? null : theme.accent.custom);
export const accentFill = (theme: DocTheme): string => (typeof theme.accent === 'string' ? ACCENTS[theme.accent].light.fill : theme.accent.custom);
/** The soft background has six tones; the author's own colour borrows the blue one. */
export const toneOf = (theme: DocTheme): QuizAccent => (typeof theme.accent === 'string' ? theme.accent : 'blue');
/** One of Meldy's six. A soft background is made of the colour, so it goes along. */
export const withAccent = (theme: DocTheme, accent: QuizAccent): DocTheme => ({ ...theme, accent, background: theme.background.kind === 'soft' ? { kind: 'soft', tone: accent } : theme.background });
/** The author's own colour, moved as little as white words on it need. */
export const withOwnAccent = (theme: DocTheme, hex: string): DocTheme => ({ ...theme, accent: { custom: readableAccent(hex, '#ffffff').color } });
export const sameTheme = (a: DocTheme, b: DocTheme): boolean => sameValue(a, b);

// ─────────────────────────────────────────────── the messages after the test

/** The places of the messages in the order of their percents (the page keeps them in any). */
export const bandOrder = (bands: readonly ResultBand[]): number[] => bands.map((_, at) => at).sort((a, b) => bands[a].from - bands[b].from);

const put = (bands: readonly ResultBand[], at: number, patch: Partial<ResultBand>): ResultBand[] => bands.map((band, k) => (k === at ? { ...band, ...patch } : band));
const EMPTY = { title: '', text: '', image: null };

/** The next message: the first covers everything, each one after takes the upper half of the last. Null: no room. */
export function addBand(bands: readonly ResultBand[]): ResultBand[] | null {
  if (bands.length >= DOC_MAX_BANDS) return null;
  const order = bandOrder(bands);
  const last = order[order.length - 1];
  if (last === undefined) return [{ from: 0, to: 100, ...EMPTY }];
  const { from, to } = bands[last];
  if (to < 100) return [...bands, { from: to + 1, to: 100, ...EMPTY }];
  if (from >= to) return null;
  const middle = Math.ceil((from + to) / 2);
  return [...put(bands, last, { to: middle - 1 }), { from: middle, to, ...EMPTY }];
}

/** Without the message `at`; its percents go to the one before it, or to the next when it was the first. */
export function dropBand(bands: readonly ResultBand[], at: number): ResultBand[] {
  const order = bandOrder(bands);
  const place = order.indexOf(at);
  const [before, after] = [order[place - 1], order[place + 1]];
  const heir = before !== undefined ? put(bands, before, { to: bands[at].to }) : after !== undefined ? put(bands, after, { from: bands[at].from }) : bands;
  return heir.filter((_, k) => k !== at);
}

/**
 * Where the message `at` starts. The one before it ends right there when the two were side by side or would share a
 * percent; a gap the author has left between them stays a gap. Both keep at least one percent.
 */
export function moveBorder(bands: readonly ResultBand[], at: number, from: number): ResultBand[] {
  const order = bandOrder(bands);
  const before = order[order.indexOf(at) - 1];
  const least = before === undefined ? 0 : bands[before].from + 1;
  const start = Math.max(least, Math.min(bands[at].to, Math.round(from)));
  const moved = put(bands, at, { from: start });
  if (before === undefined || (bands[before].to < bands[at].from - 1 && bands[before].to < start)) return moved;
  return put(moved, before, { to: start - 1 });
}

/** The button has both its words and an address that opens. */
export const ctaWhole = (cta: TestDoc['results']['cta']): boolean => cta !== null && cta.label.trim() !== '' && urlOk(cta.url) && !/\s/.test(cta.url);
/** «meldy.ru/x» typed without the beginning of an address. */
export const withScheme = (raw: string): string => {
  const url = raw.trim();
  return /^[^\s/:]+\.[^\s/:]{2,}(\/\S*)?$/.test(url) ? `https://${url}` : url;
};

/** What of the results a pupil sees: a message without a title and a button without an address are not finished yet. */
export function finishedResults(doc: TestDoc): TestDoc {
  const { bands, cta } = doc.results;
  if (bands.every((band) => band.title.trim()) && (cta === null || ctaWhole(cta))) return doc;
  return { ...doc, results: { bands: bands.filter((band) => band.title.trim()), cta: ctaWhole(cta) ? cta : null } };
}

/** A result near `percent`: the points are whole, so a test of 13 points has no 80 %, and the page says so too. */
export function resultAt(doc: TestDoc, items: ReadonlyMap<string, DocItem>, percent: number): DocResultView {
  const max = gradeDoc(doc, items, {}).max || 10;
  const score = Math.round((max * percent) / 100);
  const real = Math.round((100 * score) / max);
  return { score, max, percent: real, band: bandFor(doc, real) };
}

// ─────────────────────────────────────────────── the live page

/** What the live page draws. */
export interface LivePage {
  doc: TestDoc;
  items: ReadonlyMap<string, DocItem>;
}
export const livePage = (page: SheetPage): LivePage => ({ doc: finishedResults(page.doc), items: new Map(page.items.map((item) => [item.id, item])) });

const SAMPLE: DocItem = { id: 'sample', kind: 'single', code: false, stem: STUDIO.sampleStem, options: [...STUDIO.sampleOptions], correct: [0] };
/** An empty test has no page to try a colour on: a question of nobody's stands there instead. */
export function withSample(live: LivePage): LivePage {
  if (live.items.size > 0) return live;
  const block: QuestionBlock = { id: 'sample', type: 'question', item_id: SAMPLE.id, points: 1, required: false };
  return { doc: { ...live.doc, blocks: [...live.doc.blocks, block] }, items: new Map([[SAMPLE.id, SAMPLE]]) };
}

/** The step that holds a block, or the last one before it that a pupil sees; the first when there is none. */
export function stepOf({ doc, items }: LivePage, blockId: string | null, order: readonly string[]): number {
  if (!blockId) return 0;
  const steps = stepsOf(doc, visibleBlocks(doc, items));
  const home = new Map(steps.flatMap((step, at) => step.blocks.map((block) => [block.id, at] as const)));
  for (let at = order.indexOf(blockId); at >= 0; at -= 1) {
    const step = home.get(order[at]);
    if (step !== undefined) return step;
  }
  return 0;
}

/** Enough questions to fill the frame; a page of 240 drawn anew at every press of a colour would be felt. */
export const LIVE_QUESTIONS = 8;
/** The page with only the beginning of the step `at`: the other steps keep their questions, so every number stays. */
export function shortened(live: LivePage, at: number): LivePage {
  const steps = stepsOf(live.doc, visibleBlocks(live.doc, live.items));
  const blocks = steps[Math.min(at, steps.length - 1)]?.blocks ?? [];
  let questions = 0;
  const cut = blocks.findIndex((block) => block.type === 'question' && (questions += 1) > LIVE_QUESTIONS);
  if (cut < 0) return live;
  const away = new Set(blocks.slice(cut).map((block) => block.id));
  return { ...live, doc: { ...live.doc, blocks: live.doc.blocks.filter((block) => !away.has(block.id)) } };
}

/** One answer chosen beforehand, so that a new colour shows at once: the first line of the first question with lines. */
export function sampleAnswer({ doc, items }: LivePage): Answers {
  for (const block of doc.blocks) {
    const item = block.type === 'question' ? items.get(block.item_id) : undefined;
    if (item && (item.kind === 'single' || item.kind === 'multiple') && item.options.length > 0) return { [item.id]: { chosen: [0] } };
  }
  return {};
}
