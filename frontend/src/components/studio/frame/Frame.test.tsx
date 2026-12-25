import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakePictures } from '../testkit/fakePictures';
import { createFakeSheet, type SheetExample } from '../testkit/fakeSheet';
import { EXAMPLES } from '../testkit/examples';
import { Frame } from './Frame';
import { createPlace } from './place';

vi.mock('../../../api/materials', () => ({ listLectures: vi.fn(async () => []) }));
vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));

const plain = (node: Element | null | undefined) => (node?.textContent ?? '').replace(/\u00a0/g, ' ');
const one = <T extends Element = HTMLElement>(selector: string) => document.querySelector<T>(selector);
const rest = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms));
const press = async (selector: string) => {
  const target = one(selector);
  if (!target) throw new Error(`no ${selector}`);
  fireEvent.click(target);
  await rest();
};
const menu = (key: string) => press(`[role=menu] [data-key="${key}"]`);
const more = async (key: string) => { await press('[data-act=more]'); await menu(key); };
const dialog = () => plain(one('[role=dialog]'));
const toast = () => plain(one('[data-toast] span'));

function width(px: number) {
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: px });
}
async function stand(from: SheetExample, px = 1366) {
  width(px);
  const data = createFakeSheet(from);
  const place = createPlace(data);
  const go = vi.fn();
  const pictures = createFakePictures(data, 0);
  render(<MemoryRouter><Frame data={data} place={place} pictures={pictures} userId="u1" go={go} /></MemoryRouter>);
  await rest();
  const ids = () => [...data.get().questions.keys()];
  const key = (code: string, on: Element = document.activeElement ?? document.body, held: object = { ctrlKey: true }) => { fireEvent.keyDown(on, { code, key: code, ...held }); return rest(); };
  return { data, place, go, ids, key };
}

beforeEach(() => { vi.useFakeTimers(); localStorage.clear(); });
afterEach(() => { cleanup(); vi.useRealTimers(); width(1024); });

describe('the bar', () => {
  it('names the test, says it is saved, and the name typed there is the name on the sheet', async () => {
    const s = await stand(EXAMPLES.chemistry5());
    const name = one<HTMLInputElement>('[data-name]')!;
    expect(name.value).toBe('Кислоты и основания, 9 Б');
    expect(one('[data-save-line]')?.dataset.saveLine).toBe('saved');
    fireEvent.change(name, { target: { value: 'Кислоты' } });
    expect(s.data.get().doc.title).toBe('Кислоты');
    expect(document.documentElement.dataset.sheet).toBe('');
  });
  it('«Сохранить» leads to the question that waits for a yes, and flashes when all is saved', async () => {
    const s = await stand(EXAMPLES.answered());
    const [first] = s.ids();
    act(() => s.data.edit(first, (draft) => ({ ...draft, correct: [0] })));
    await press('[data-act=save]');
    expect(s.place.get().open).toBe(first);
    expect(one('[data-save-line]')?.dataset.saveLine).toBe('waits');
    act(() => s.data.answer(first, true));
    await press('[data-act=save]');
    expect(one('[data-save-line]')?.dataset.flash).toBe('true');
    // Read out, and nothing jumps up over the sheet.
    expect([plain(one('.kf > .kf-sr')), one('[data-toast]')]).toEqual(['Сохранено', null]);
  });
  it('Ctrl + S, Z and Y work on every tab by the key, whatever the layout', async () => {
    const s = await stand(EXAMPLES.chemistry5());
    act(() => s.data.setHead({ title: 'Кислоты' }, 'title'));
    await s.key('KeyZ', document.body);
    expect(s.data.get().doc.title).toBe('Кислоты и основания, 9 Б');
    await press('[data-tab=look]');
    await s.key('KeyY', document.body);
    expect(s.data.get().doc.title).toBe('Кислоты');
    await s.key('KeyS', document.body);
    expect(plain(one('.kf > .kf-sr'))).toBe('Сохранено');
  });
  it('«Отправить» saves first and goes to the sending; with nothing ready it says what is missing and opens it', async () => {
    const s = await stand(EXAMPLES.chemistry5());
    await press('[data-act=send]');
    expect(s.go).toHaveBeenCalledWith('/exams/c/test-1/quizzes/new?all=1&design=1');
    cleanup();
    const begun = await stand(EXAMPLES.begun());
    await press('[data-act=send]');
    expect(begun.go).not.toHaveBeenCalled();
    expect(begun.place.get().open).toBe(begun.ids()[0]);
    expect(toast()).toMatch(/вопрос/i);
  });
  it('an exam speaks of itself', async () => {
    await stand(EXAMPLES.exam());
    await press('[data-act=more]');
    // «Входной тест» is the name of an example, whoever takes it.
    const words = (plain(one('[role=menu]')) + plain(one('.kf-bar'))).replace('входной тест', '');
    expect(words).toContain('Проверить экзамен');
    expect(words).not.toMatch(/тест|ученик/i);
  });
  it('a phone has the bar below; the steps back and the looking are in «Ещё»', async () => {
    const s = await stand(EXAMPLES.chemistry5(), 390);
    expect([one('[data-act=undo]'), one('[data-act=view]')]).toEqual([null, null]);
    await press('[data-phonebar] [data-add=question]');
    expect(s.ids()).toHaveLength(6);
    await rest(300);
    // While it is being written the bar makes way for the keyboard.
    expect(one('[data-phonebar]')).toBeNull();
    act(() => { (document.activeElement as HTMLElement).blur(); });
    await rest(300);
    expect(one('[data-phonebar]')).not.toBeNull();
    await more('undo');
    expect(s.ids()).toHaveLength(5);
    await more('view');
    expect(one('[data-view]') ?? one('[role=dialog]')).not.toBeNull();
  });
});

describe('«Ещё»', () => {
  it('counts what the check would show; a row there leads to its question', async () => {
    const s = await stand(EXAMPLES.begun());
    await press('[data-act=more]');
    expect(plain(one('[role=menu] [data-key=check]'))).toMatch(/1$/);
    await menu('check');
    expect(dialog()).toContain('Ученики не увидят 1 вопрос:');
    await press('[data-check]');
    expect([one('[role=dialog]'), s.place.get().open]).toEqual([null, s.ids()[0]]);
  });
  it('an example is put with one step back', async () => {
    const s = await stand(EXAMPLES.empty());
    await more('example');
    await menu('topic_check');
    expect(s.ids().length).toBeGreaterThan(3);
    expect(toast()).toContain('поменяйте вопросы на свои');
    await press('[data-toast] button');
    expect([s.ids().length, one('[data-toast]')]).toEqual([0, null]);
  });
  it('the line with «Вернуть» goes by itself, and with the next step', async () => {
    const s = await stand(EXAMPLES.empty());
    await more('example');
    await menu('topic_check');
    act(() => s.data.setHead({ title: 'Своё' }, 'title'));
    expect(one('[data-toast]')).toBeNull();
    act(() => s.data.tell('Готово'));
    await rest(7900);
    expect(toast()).toBe('Готово');
    await rest(200);
    expect(one('[data-toast]')).toBeNull();
  });
  it('the page of the test is a press away', async () => {
    const s = await stand(EXAMPLES.chemistry5());
    await more('home');
    expect(s.go).toHaveBeenCalledWith('/exams/c/test-1');
  });
});

describe('«Править текстом» holds its words', () => {
  const held = async () => {
    const s = await stand(EXAMPLES.chemistry5());
    await more('text');
    const area = one<HTMLTextAreaElement>('.kf-text textarea')!;
    fireEvent.change(area, { target: { value: area.value.replace('Какая кислота', 'Которая кислота') } });
    await rest();
    return s;
  };
  const stem = (s: Awaited<ReturnType<typeof stand>>) => s.data.get().questions.get(s.ids()[0])!.draft.stem;
  it('another tab asks about them: back, drop, apply', async () => {
    const s = await held();
    await press('[data-tab=look]');
    expect(dialog()).toContain('Текст не применён');
    await press('[data-held-act=back]');
    expect([s.place.get().tab, stem(s)]).toEqual(['text', expect.stringContaining('Какая')]);
    await press('[data-tab=look]');
    await press('[data-held-act=drop]');
    expect([s.place.get().tab, stem(s)]).toEqual(['look', expect.stringContaining('Какая')]);
  });
  it('«Применить» puts them on the sheet and goes on', async () => {
    const s = await held();
    await press('[data-tab=write]');
    await press('[data-held-act=go]');
    expect([s.place.get().tab, stem(s)]).toEqual(['write', expect.stringContaining('Которая')]);
  });
  it('«Сохранить» and «Отправить» take them along', async () => {
    const s = await held();
    await press('[data-act=save]');
    expect(stem(s)).toContain('Которая');
    expect(s.place.get().tab).toBe('text');
    await press('[data-act=send]');
    expect(s.go).toHaveBeenCalledTimes(1);
  });
});
