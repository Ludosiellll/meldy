import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { joinWork, readDrafts } from '../../../lib/studio/drafts';
import { normalizeDoc, sameValue } from '../../../lib/studio/doc';
import { rowOf, sameQuestion } from '../../../lib/studio/questionEdits';
import { sheetCopies } from '../../../lib/draftRescue';
import type { SheetData, SheetDraft, SheetQuestion } from '../../../types/sheet';
import { EXAMPLES } from '../testkit/examples';
import { openSheet } from './openSheet';
import type { OpenOptions } from './opening';
import type { TestDoc } from '../../../types/testDoc';
import { act, dice, pick, pupils, whole, type Dice } from './testkit/hands';
import type { MemoryServer } from './testkit/memoryServer';
import { onServer, TEST_ID } from './testkit/onServer';

/**
 * Whatever is done, in any order, with a network that fails in any way: nothing written is lost, nothing is saved twice,
 * nothing goes over a pupil without a yes, and the line under the name says «сохранено» only of what the server has.
 */
const RUNS = Number(import.meta.env.SHEET_RUNS ?? 25);
/** One failure again: SHEET_FROM=<its seed> SHEET_RUNS=1. */
const FROM = Number(import.meta.env.SHEET_FROM ?? 1);
const LONG = 600_000;
const rest = (ms = 0) => vi.advanceTimersByTimeAsync(ms);
const say = (steps: string[]) => steps.slice(-40).join('\n');

/** The sheet as the server would give it back now: every question's words, wherever they are kept. */
function onServerNow(server: MemoryServer): { doc: unknown; words: Map<string, SheetDraft> } {
  if (!server.stored) return { doc: { title: '', blocks: [] }, words: new Map() };
  const drafts = readDrafts(server.stored.drafts);
  const { doc, words } = joinWork(normalizeDoc(server.stored.doc).doc, drafts, new Set(server.rowsById.keys()), () => undefined);
  for (const block of doc.blocks) {
    const row = block.type === 'question' ? server.rowsById.get(block.item_id) : undefined;
    if (row) words.set(block.id, drafts.edits[row.id]?.draft ?? rowOf(row).draft);
  }
  return { doc, words };
}
/** What is on the sheet and not on the server; null: it has everything. */
function missing(data: SheetData, server: MemoryServer): string | null {
  const { doc, questions } = data.get();
  // A new test that nothing was written in: there is nothing to keep of it.
  if (!server.stored && !doc.title && !doc.blocks.length) return null;
  const there = onServerNow(server);
  for (const [id, { draft }] of questions) {
    const kept = there.words.get(id);
    if (!kept) return `${id} is not there: ${draft.stem}`;
    if (!sameQuestion(kept, draft)) return `${id} is another: ${JSON.stringify([kept, draft], (_, value) => (typeof value === 'string' && value.startsWith('data:') ? 'a picture' : value))}`;
  }
  // A cover without words of its own says the name of the test, so the server is given the name.
  const here = { ...doc, blocks: doc.blocks.map((block) => (block.type === 'cover' && !block.title ? { ...block, title: doc.title } : block)) };
  if (sameValue(there.doc, here)) return null;
  const [a, b] = [there.doc as TestDoc, here].map(({ blocks, ...page }) => [blocks.map((block) => block.id).join(' '), page, ...blocks.map((block) => block)]);
  return `the page is another: ${JSON.stringify([a.filter((entry, at) => !sameValue(entry, b[at])), b.filter((entry, at) => !sameValue(entry, a[at]))])}`;
}
/** A row for every question and no other; no two rows were made of one. */
function doubled(data: SheetData, server: MemoryServer): string | null {
  const rows = [...server.rowsById.keys()].sort();
  const used = [...data.get().questions.values()].flatMap((one) => one.itemId ?? []).sort();
  if (!sameValue(rows, used)) return `rows ${rows.length}, on the sheet ${used.length}`;
  const refs = [...server.rowsById.values()].flatMap((row) => row.import_ref ?? []);
  return new Set(refs).size === refs.length ? null : 'one question, two rows';
}
/** Words that changed though nobody touched them. A text with gaps is its question's make: that one may be taken back. */
function changedBySelf(data: SheetData, was: ReadonlyMap<string, SheetQuestion>): string[] {
  return [...was].flatMap(([id, { draft }]) => {
    const now = data.get().questions.get(id)?.draft;
    if (!now) return [];
    const cloze = draft.kind === 'cloze' || now.kind === 'cloze';
    return now.explanation === draft.explanation && (cloze || now.stem === draft.stem) ? [] : [`${id}: «${draft.stem}» «${draft.explanation}» → «${now.stem}» «${now.explanation}»`];
  });
}
/** What is wrong with a line that has just been said; asked at every notice, told at the end of the step. */
function lies(data: SheetData, server: MemoryServer): string[] {
  const found: string[] = [];
  data.subscribe(() => {
    const { save } = data.get();
    const not = save.kind === 'saved' || save.kind === 'empty' ? missing(data, server) : null;
    if (not) found.push(`«сохранено», but ${not}`);
    if (save.kind === 'failed' && !save.message.startsWith('Сервер не ответил')) found.push(save.message);
  });
  return found;
}

beforeEach(() => { vi.useFakeTimers(); localStorage.clear(); });
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

const each = (runs: number, one: (roll: Dice, seed: number) => Promise<void>) => async () => {
  for (let seed = FROM; seed < FROM + runs; seed += 1) {
    const ids = dice(seed + 1000);
    vi.spyOn(crypto, 'getRandomValues').mockImplementation((bytes) => { new Uint8Array((bytes as Uint8Array).buffer).forEach((_, at, all) => { all[at] = ids() * 256; }); return bytes; });
    await one(dice(seed), seed);
  }
};
/** A test opened; the time of its reading passes. */
async function start(options: OpenOptions): Promise<SheetData> {
  const opening = openSheet(options);
  await rest(500);
  return (await opening).data;
}
/** Everything the page listens to, so that a closed tab hears nothing any more. */
const listen = { window: window.addEventListener.bind(window), document: document.addEventListener.bind(document) };
function ears() {
  const heard: Array<() => void> = [];
  for (const [name, on] of [['window', window], ['document', document]] as const) {
    vi.spyOn(on as Window, 'addEventListener').mockImplementation((event: string, hear: EventListenerOrEventListenerObject) => {
      listen[name](event, hear);
      heard.push(() => on.removeEventListener(event, hear));
    });
  }
  return { deaf: () => { for (const stop of heard.splice(0)) stop(); } };
}
async function settle(data: SheetData, server: MemoryServer) {
  server.fault = () => null;
  for (let round = 0; round < 20 && (round < 3 || data.get().save.kind === 'saving'); round += 1) {
    void data.save();
    await rest(2500);
  }
}
const badNet = (roll: Dice) => () => { const luck = roll(); return luck < 0.12 ? 'offline' as const : luck < 0.24 ? 'lost' as const : luck < 0.27 ? { code: 'XX000' } : null; };

describe('one tab', () => {
  it('keeps everything, whatever is done and however the network fails', each(RUNS, async (roll, seed) => {
    const { server, meta } = onServer(EXAMPLES[pick(roll, ['empty', 'begun', 'chemistry5', 'kinds'] as const)]());
    const data = await start({ server, meta });
    server.fault = badNet(roll);
    server.pause = pick(roll, [0, 100, 900]);
    const steps: string[] = [];
    const lied = lies(data, server);
    for (let i = 0; i < 40; i += 1) {
      steps.push(act(roll, data));
      const { questions } = data.get();
      await rest(pick(roll, [0, 0, 50, 300, 900, 2500]));
      expect([...lied, ...changedBySelf(data, questions)], `seed ${seed}\n${say(steps)}`).toEqual([]);
    }
    await settle(data, server);
    const ending = `seed ${seed}\n${say(steps)}`;
    expect(data.get().save.kind, ending).toMatch(/^(saved|empty)$/);
    expect(missing(data, server), ending).toBeNull();
    expect(doubled(data, server), ending).toBeNull();
    expect(server.atOnce, ending).toBeLessThanOrEqual(1);
    expect([...data.get().questions.values()].filter((one) => one.hold), ending).toEqual([]);
  }), LONG);

  it('never goes over a pupil without a yes', each(RUNS, async (roll, seed) => {
    const { server, meta } = onServer(EXAMPLES[pick(roll, ['answered', 'writing'] as const)]());
    const data = await start({ server, meta });
    server.fault = badNet(roll);
    server.pause = pick(roll, [0, 100, 900]);
    const steps: string[] = [];
    let yes = 0;
    const answer = data.answer;
    data.answer = (id, agreed) => { if (agreed) yes += 1; answer(id, agreed); };
    const lied = lies(data, server);
    const agreed = () => server.calls.filter((call) => (call.name === 'change' && call.args[2] === true) || (call.name === 'remove' && call.args[1] === true));
    for (let i = 0; i < 40; i += 1) {
      steps.push(act(roll, data));
      if (roll() < 0.15) { pupils(roll, server); steps.push('pupils'); }
      const { questions } = data.get();
      await rest(pick(roll, [0, 0, 50, 300, 900, 2500]));
      expect([...lied, ...changedBySelf(data, questions)], `seed ${seed}\n${say(steps)}`).toEqual([]);
      if (yes === 0) expect(agreed(), `seed ${seed}: a yes nobody said\n${say(steps)}`).toEqual([]);
    }
    // Everyone is answered «нет», and then all of it is on the server.
    server.fault = () => null;
    for (let round = 0; round < 12; round += 1) {
      for (const [id, one] of data.get().questions) if (one.hold?.status === 'ask') data.answer(id, false); else if (one.hold) data.dismiss(id);
      void data.save();
      await rest(2500);
    }
    const ending = `seed ${seed}\n${say(steps)}`;
    expect([data.get().save.kind, ...[...data.get().questions.values()].filter((one) => one.hold).map((one) => JSON.stringify([one, server.rowsById.get(one.itemId!)]))], ending).toEqual(['saved']);
    expect(missing(data, server), ending).toBeNull();
    expect(doubled(data, server), ending).toBeNull();
  }), LONG);

  it('finds everything again after the tab was closed at any moment', each(RUNS, async (roll, seed) => {
    const { server, meta } = onServer(EXAMPLES[pick(roll, ['empty', 'begun', 'chemistry5'] as const)]());
    const steps: string[] = [];
    const { deaf } = ears();
    for (let visit = 0; visit < 4; visit += 1) {
      server.fault = () => null;
      const data = await start({ server, meta, copies: sheetCopies('user', TEST_ID) });
      await rest();
      server.fault = badNet(roll);
      server.pause = pick(roll, [0, 100, 900]);
      for (let i = 0; i < 12; i += 1) {
        steps.push(act(roll, data));
        await rest(pick(roll, [0, 0, 50, 300, 900, 2500]));
      }
      // The tab dies: the browser says so, the calls on their way end somewhere, the page hears nothing any more.
      const { doc, questions } = data.get();
      window.dispatchEvent(new Event('pagehide'));
      deaf();
      steps.push(`— closed, ${data.get().save.kind} —`);
      const waits = [...questions.values()].some((one) => one.hold);
      vi.clearAllTimers();
      server.fault = () => (roll() < 0.5 ? 'offline' : 'lost');
      server.pause = 0;
      await rest();
      server.fault = () => null;
      const again = await start({ server, meta, copies: sheetCopies('user', TEST_ID) });
      const ending = `seed ${seed}, visit ${visit}\n${say(steps)}`;
      const now = again.get();
      if (!waits) {
        for (const [id, { draft }] of questions) {
          expect(now.questions.has(id), `${id} is lost, ${ending}`).toBe(true);
          expect(sameQuestion(now.questions.get(id)!.draft, draft), `${id} is another: ${JSON.stringify([draft, now.questions.get(id)!.draft])} ${ending}`).toBe(true);
        }
        expect(now.doc.blocks.map((block) => block.id), ending).toEqual(doc.blocks.map((block) => block.id));
        expect(now.doc.title, ending).toBe(doc.title);
        expect([...now.questions.values()].filter((one) => one.hold), ending).toEqual([]);
      }
      await settle(again, server);
      expect(missing(again, server), ending).toBeNull();
      expect(doubled(again, server), ending).toBeNull();
      expect(Object.keys(localStorage).filter((key) => key.startsWith('meldy_sheet')), ending).toEqual([]);
      vi.clearAllTimers();
      deaf();
    }
  }), LONG);
});

describe('two tabs', () => {
  it('end with one test that has the words of both', each(RUNS, async (roll, seed) => {
    const { server, meta } = onServer(EXAMPLES[pick(roll, ['chemistry5', 'kinds'] as const)]());
    const tabs = [await start({ server, meta }), await start({ server, meta })];
    server.pause = pick(roll, [0, 100]);
    const steps: string[] = [];
    // Each tab writes new questions and corrects its own half of the old ones: nothing of it may be lost or asked about.
    const old = [...tabs[0].get().questions.keys()];
    const wrote = new Map<string, string>();
    let n = 0;
    for (let i = 0; i < 24; i += 1) {
      const who = roll() < 0.5 ? 0 : 1;
      const data = tabs[who];
      const mine = old.filter((_, at) => at % 2 === who);
      const luck = roll();
      if (luck < 0.45) {
        const id = pick(roll, mine);
        const token = `слово${(n += 1)}`;
        data.edit(id, (draft) => ({ ...draft, explanation: token }), 'why');
        wrote.set(id, token);
        steps.push(`${who}: ${id} ${token}`);
      } else if (luck < 0.65) {
        const id = data.addQuestion('single', Math.floor(roll() * data.get().doc.blocks.length))!;
        const token = `новое${(n += 1)}`;
        data.edit(id, () => ({ ...whole(roll, 'single'), explanation: token }));
        if (roll() < 0.7) data.leave(id);
        wrote.set(id, token);
        steps.push(`${who}: new ${id} ${token}`);
      } else if (luck < 0.8) { data.move(pick(roll, old), Math.floor(roll() * 5)); steps.push(`${who}: move`); }
      else { void data.save(); steps.push(`${who}: save`); }
      await rest(pick(roll, [0, 50, 900, 2500]));
    }
    for (let round = 0; round < 6; round += 1) for (const data of tabs) { void data.save(); await rest(3000); }
    const ending = `seed ${seed}\n${say(steps)}`;
    for (const data of tabs) {
      expect(data.get().save, ending).toMatchObject({ kind: 'saved' });
      expect([...data.get().questions.values()].filter((one) => one.hold), ending).toEqual([]);
    }
    const last = await start({ server, meta });
    for (const [id, token] of wrote) expect(last.get().questions.get(id)?.draft.explanation, `${id}, ${ending}`).toBe(token);
    expect(last.get().questions.size, ending).toBe(old.length + [...wrote.keys()].filter((id) => !old.includes(id)).length);
    expect(doubled(last, server), ending).toBeNull();
  }), LONG);

  it('ask when both changed one thing, and lose neither', each(RUNS, async (roll, seed) => {
    const { server, meta } = onServer(EXAMPLES.chemistry5());
    const tabs = [await start({ server, meta }), await start({ server, meta })];
    const [id] = tabs[0].get().questions.keys();
    tabs.forEach((data, who) => data.edit(id, (draft) => ({ ...draft, stem: `вкладка${who}` }), 'stem'));
    const first = roll() < 0.5 ? 0 : 1;
    void tabs[first].save();
    await rest(pick(roll, [0, 3000]));
    void tabs[1 - first].save();
    await rest(3000);
    const { hold, draft } = tabs[1 - first].get().questions.get(id)!;
    expect(draft.stem).toBe(`вкладка${1 - first}`);
    expect(hold, `seed ${seed}`).toMatchObject({ status: 'changed', theirs: { stem: `вкладка${first}` } });
    // Opened a third time, both are still there.
    const third = await start({ server, meta });
    expect(third.get().questions.get(id)).toMatchObject({ draft: { stem: `вкладка${1 - first}` }, hold: { status: 'changed', theirs: { stem: `вкладка${first}` } } });
  }), LONG);
});
