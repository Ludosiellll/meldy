import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SheetData, SheetField, SheetTools } from '../../../types/sheet';
import { sheetSize } from '../../../types/sheet';
import { newBlock } from '../../../lib/studio/doc';
import { formList } from '../../../lib/studio/sheetModel';
import { openSheet } from '../data/openSheet';
import { long, onServer } from '../data/testkit/onServer';
import { createPlace } from '../frame/place';
import { createFakePictures } from '../testkit/fakePictures';
import { createFakeSheet, type SheetExample } from '../testkit/fakeSheet';
import { sheetWords } from '../copySheet';
import { dragLine } from './drag';
import type { Room } from './room';
import { EXAMPLES, example, question } from '../testkit/examples';
import Page from './Page';

vi.mock('../../../api/materials', () => ({ listLectures: vi.fn(async () => [{ id: 'l1', title: 'Мыла и щёлочи' }]) }));
vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));

const WORDS = sheetWords(false);
const plain = (node: Element | null) => (node?.textContent ?? '').replace(/\u00a0/g, ' ');

/** The sheet over the fake data: what a teacher does, and what the data hears of it. */
function stand(from: SheetExample, width = 1366, data: SheetData = createFakeSheet(from, { pause: 0 })) {
  const place = createPlace(data);
  const tools: SheetTools = { openPaste: vi.fn(), openExamples: vi.fn(), openLecture: vi.fn() };
  const view = render(<Page data={data} place={place} tools={tools} pictures={createFakePictures(data, 0)} size={sheetSize(width)} />);
  const node = (id: string) => view.container.querySelector<HTMLElement>(`[data-id="${id}"]`)!;
  const open = (id: string, field: SheetField = 'stem', at: 'start' | 'end' | number = 'end') => act(() => place.goTo(id, field, at));
  const field = (name: string) => view.container.querySelector<HTMLTextAreaElement>(`[data-open] [data-f="${name}"]`)!;
  const type = (name: string, value: string) => fireEvent.change(field(name), { target: { value } });
  const key = (keyName: string, more: object = {}) => fireEvent.keyDown(document.activeElement!, { key: keyName, ...more });
  const at = () => (document.activeElement as HTMLElement).dataset.f ?? (document.activeElement as HTMLElement).dataset.id ?? '';
  const draft = (id: string) => data.get().questions.get(id)!.draft;
  const ids = () => data.get().doc.blocks.map((block) => block.id);
  return { ...view, data, place, tools, node, open, field, type, key, at, draft, ids };
}
const paste = (target: Element, text: string) => {
  const event = Object.assign(new Event('paste', { bubbles: true, cancelable: true }), { clipboardData: { files: [], getData: () => text } });
  act(() => { target.dispatchEvent(event); });
  return event;
};
const two = () => example('Проба', [question('single', 'Первый', { options: ['да', 'нет'], correct: [0] }), question('single', 'Второй', { options: ['раз', 'два', '', ''] })]);

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('an empty test', () => {
  it('starts with its name; Enter goes to the tiles and makes nothing', () => {
    const s = stand(EXAMPLES.empty());
    expect(s.at()).toBe('title');
    s.key('Enter');
    expect((document.activeElement as HTMLElement).dataset.tile).toBe('single');
    expect(s.ids()).toEqual([]);
    s.key('ArrowRight');
    expect((document.activeElement as HTMLElement).dataset.tile).toBe('multiple');
  });
  it('a tile makes a question of its kind with the caret in it', () => {
    const s = stand(EXAMPLES.empty());
    fireEvent.click(s.container.querySelector('[data-tile="short"]')!);
    expect(s.ids()).toHaveLength(1);
    expect(s.data.get().questions.get(s.ids()[0])!.kind).toBe('short');
    expect(s.at()).toBe('stem');
  });
  it('the other ways are the dialogs of the frame', () => {
    const s = stand(EXAMPLES.empty());
    for (const way of ['paste', 'examples', 'lecture']) fireEvent.click(s.container.querySelector(`[data-way="${way}"]`)!);
    expect(s.tools.openPaste).toHaveBeenCalledWith(undefined);
    expect(s.tools.openExamples).toHaveBeenCalledOnce();
    expect(s.tools.openLecture).toHaveBeenCalledOnce();
  });
  it('a phone does not bring up its keyboard by itself', () => {
    stand(EXAMPLES.empty(), 390);
    expect(document.activeElement).toBe(document.body);
  });
});

describe('the nine kinds, written where they stand', () => {
  it('one answer: words, a new option by Enter, the letter marks it', () => {
    const s = stand(two());
    s.open('q1', 'opt:1');
    s.key('Enter');
    expect(s.at()).toBe('opt:2');
    s.type('opt:2', 'может быть');
    fireEvent.click(s.container.querySelector('[data-open] [data-mark="2"]')!);
    expect(s.draft('q1')).toMatchObject({ correct: [2], options: [{ text: 'да' }, { text: 'нет' }, { text: 'может быть' }] });
    expect(s.at()).toBe('opt:2');
  });
  it('several answers: every letter is a mark of its own', () => {
    const s = stand(EXAMPLES.kinds());
    s.open('q2');
    fireEvent.click(s.container.querySelector('[data-open] [data-mark="2"]')!);
    fireEvent.click(s.container.querySelector('[data-open] [data-mark="0"]')!);
    expect(s.draft('q2').correct).toEqual([1, 2]);
  });
  it('true or false', () => {
    const s = stand(EXAMPLES.kinds());
    s.open('q3');
    fireEvent.click(within(s.node('q3')).getByRole('button', { name: 'Неверно' }));
    expect(s.draft('q3').correct).toEqual([1]);
  });
  it('a short answer: one more that counts, and away with it', () => {
    const s = stand(EXAMPLES.kinds());
    s.open('q4', 'form:1');
    fireEvent.click(within(s.node('q4')).getByRole('button', { name: WORDS.question.addForm }));
    expect(s.at()).toBe('form:2');
    s.type('form:2', 'нейтрализация раствора');
    expect(formList(s.draft('q4'))).toEqual(['нейтрализация', 'реакция нейтрализации', 'нейтрализация раствора']);
    fireEvent.click(s.container.querySelector('[data-open] [data-drop="0"]')!);
    expect(s.field('form:0').value).toBe('реакция нейтрализации');
  });
  it('a number: what will count is said under it', () => {
    const s = stand(EXAMPLES.kinds());
    s.open('q5', 'num');
    s.type('num', '100');
    s.type('tol', '1');
    s.type('unit', 'г');
    expect(s.draft('q5')).toMatchObject({ numbers: '100', tolerance: '1', unit: 'г' });
    expect(within(s.node('q5')).getByText(/от 99 до 101/)).toBeTruthy();
  });
  it('an order: a line up and down, by the arrow and by the keys', () => {
    const s = stand(EXAMPLES.kinds());
    s.open('q6', 'item:0');
    s.key('ArrowDown', { altKey: true });
    expect(s.draft('q6').options.map((o) => o.text).slice(0, 2)).toEqual(['SO₂', 'S']);
    expect(s.at()).toBe('item:1');
    fireEvent.click(within(s.node('q6')).getAllByRole('button', { name: 'Выше' })[1]);
    expect(s.draft('q6').options[0].text).toBe('S');
  });
  it('pairs: Enter goes left, right, and to a new pair', () => {
    const s = stand(EXAMPLES.kinds());
    s.open('q7', 'left:2');
    s.key('Enter');
    expect(s.at()).toBe('right:2');
    s.key('Enter');
    expect(s.at()).toBe('left:3');
    s.type('left:3', 'KCl');
    s.type('right:3', 'хлорид калия');
    expect(s.draft('q7').rights![3]).toBe('хлорид калия');
  });
  it('gaps: a chosen word becomes one, its word goes to the answer', () => {
    const s = stand(EXAMPLES.kinds());
    s.open('q8');
    s.field('stem').setSelectionRange(10, 16);
    fireEvent.click(s.container.querySelector('[data-open] [data-gap]')!);
    expect(s.draft('q8').stem).toBe('В кислоте ___ становится ___, а в щёлочи ___.');
    expect(s.draft('q8').gaps).toEqual(['лакмус', 'красным', 'синим']);
  });
  it('a long answer: Meldy checks it by the lectures that are chosen', async () => {
    const s = stand(EXAMPLES.kinds());
    s.open('q9');
    fireEvent.click(within(s.node('q9')).getByRole('button', { name: WORDS.question.checksMeldy }));
    fireEvent.click(await within(s.node('q9')).findByLabelText('Мыла и щёлочи'));
    expect(s.draft('q9').materialIds).toEqual(['l1']);
    fireEvent.click(within(s.node('q9')).getByRole('button', { name: WORDS.question.checksMe }));
    expect(s.draft('q9').materialIds).toEqual([]);
  });
});

describe('a question at rest', () => {
  it('a letter marks the first answer and leaves it closed; with an answer it only opens', () => {
    const s = stand(two());
    fireEvent.click(s.node('q2').querySelector('[data-mark="1"]')!);
    expect(s.draft('q2').correct).toEqual([1]);
    expect(s.place.get().open).toBeNull();
    fireEvent.click(s.node('q2').querySelector('[data-mark="0"]')!);
    expect(s.draft('q2').correct).toEqual([1]);
    expect(s.place.get().open).toBe('q2');
    expect(s.at()).toBe('opt:0');
  });
  it('says what it lacks and its points', () => {
    const s = stand(two());
    expect(plain(s.node('q2').querySelector('[data-lack]'))).toBe('Нет верного ответа');
    expect(within(s.node('q1')).getByText('1 балл')).toBeTruthy();
  });
  it('a button of the open question may open another one: «Копия» does not fall back', () => {
    const s = stand(two());
    s.open('q1');
    fireEvent.click(within(s.node('q1')).getByRole('button', { name: 'Копия' }));
    expect(s.ids()).toHaveLength(3);
    expect(s.place.get().open).toBe(s.ids()[1]);
  });
});

describe('the keyboard', () => {
  it('a star after an answer marks it and is not kept', () => {
    const s = stand(two());
    s.open('q2', 'opt:1');
    s.type('opt:1', 'два *');
    expect(s.draft('q2')).toMatchObject({ correct: [1], options: [{ text: 'раз' }, { text: 'два' }, {}, {}] });
  });
  it('Enter in an empty option goes to the next question, after the last one makes it', () => {
    const s = stand(two());
    s.open('q1', 'opt:1');
    s.key('Enter');
    s.key('Enter');
    expect(s.place.get().open).toBe('q2');
    s.open('q2', 'opt:2');
    s.key('Enter');
    expect(s.ids()).toHaveLength(3);
    expect(s.place.get().open).toBe(s.ids()[2]);
  });
  it('Ctrl+Enter: a new question right after, of the same kind', () => {
    const s = stand(EXAMPLES.kinds());
    s.open('q4');
    s.key('Enter', { ctrlKey: true });
    const made = s.place.get().open!;
    expect(s.ids().indexOf(made)).toBe(s.ids().indexOf('q4') + 1);
    expect(s.data.get().questions.get(made)!.kind).toBe('short');
  });
  it('Escape: first the whole question, then nothing; Backspace and space do nothing to it, Delete takes it away', () => {
    const s = stand(two());
    s.open('q1', 'opt:0');
    s.key('Escape');
    expect(s.at()).toBe('q1');
    s.key('Backspace');
    s.key(' ');
    expect(s.ids()).toEqual(['q1', 'q2']);
    s.key('Enter');
    expect(s.at()).toBe('stem');
    s.key('Escape');
    s.key('ArrowDown');
    expect(s.at()).toBe('q2');
    s.key('Delete');
    expect(s.ids()).toEqual(['q1']);
    s.open('q1');
    s.key('Escape');
    s.key('Escape');
    expect(s.place.get().open).toBeNull();
  });
  it('Backspace in an empty option takes the line, never the last two', () => {
    const s = stand(two());
    s.open('q2', 'opt:3');
    s.key('Backspace');
    expect(s.at()).toBe('opt:2');
    s.key('Backspace');
    expect(s.draft('q2').options).toHaveLength(2);
    s.type('opt:1', '');
    s.key('Backspace');
    expect(s.draft('q2').options).toHaveLength(2);
    expect(s.at()).toBe('opt:0');
  });
  it('arrows walk over the lines; ← at the start of an option comes to its letter, → at its end to its buttons', () => {
    const s = stand(two());
    s.open('q2', 'stem');
    s.key('ArrowDown');
    expect(s.at()).toBe('opt:0');
    s.key('ArrowLeft');
    expect((document.activeElement as HTMLElement).dataset.mark).toBe('0');
    s.key('ArrowRight');
    expect(s.at()).toBe('opt:0');
    s.field('opt:0').setSelectionRange(3, 3);
    s.key('ArrowRight');
    expect(document.activeElement!.getAttribute('aria-label')).toMatch(/артинк/);
  });
  it('Alt+↓ moves the question and keeps the caret; Ctrl+D copies it on a Russian layout too', () => {
    const s = stand(two());
    s.open('q1', 'opt:0');
    s.key('ArrowDown', { altKey: true });
    expect(s.ids()).toEqual(['q2', 'q1']);
    expect(s.at()).toBe('opt:0');
    s.key('в', { ctrlKey: true, code: 'KeyD' });
    expect(s.ids()).toHaveLength(3);
  });
  it('nothing goes above the head: Alt+↑ on the first question leaves the cover where it is', () => {
    const s = stand(EXAMPLES.chemistry10());
    s.open('q1');
    s.key('ArrowUp', { altKey: true });
    expect(s.ids().slice(0, 2)).toEqual(['cover', 'q1']);
    expect(within(s.node('q1')).getByRole<HTMLButtonElement>('button', { name: 'Выше' }).disabled).toBe(true);
  });
  it('keys of an unfinished composition are the input method’s', () => {
    const s = stand(two());
    s.open('q1', 'opt:1');
    s.key('Enter', { isComposing: true });
    expect(s.at()).toBe('opt:1');
  });
});

describe('a question people have met', () => {
  it('a new right answer waits for a yes under the question, and the words stay', () => {
    const s = stand(EXAMPLES.answered());
    s.open('q1');
    fireEvent.click(s.node('q1').querySelector('[data-mark="0"]')!);
    const hold = s.node('q1').querySelector<HTMLElement>('[data-hold="ask"]')!;
    expect(plain(hold)).toContain('12 учеников');
    s.type('stem', 'Где НЕ пишут слитно?');
    fireEvent.click(hold.querySelector('[data-no]')!);
    expect(s.draft('q1')).toMatchObject({ stem: 'Где НЕ пишут слитно?', correct: [1] });
    expect(s.node('q1').querySelector('[data-hold]')).toBeNull();
  });
  it('its kind is closed: the reason and a copy instead of the menu', () => {
    const s = stand(EXAMPLES.answered());
    s.open('q1');
    fireEvent.click(s.node('q1').querySelector('[data-pick]')!);
    expect(screen.queryByRole('menu')).toBeNull();
    fireEvent.click(s.node('q1').querySelector('[data-copy]')!);
    expect(s.ids()).toHaveLength(6);
    expect(s.node('q1').querySelector('[data-hold]')).toBeNull();
  });
  it('a press on the waiting line of a closed question opens it and lights the box', () => {
    const s = stand(EXAMPLES.answered());
    s.open('q1');
    fireEvent.click(s.node('q1').querySelector('[data-mark="0"]')!);
    act(() => s.place.open(null));
    fireEvent.click(s.node('q1').querySelector('[data-held]')!);
    expect(s.place.get().open).toBe('q1');
    expect(s.node('q1').querySelector('[data-hold]')!.hasAttribute('data-flash')).toBe(true);
  });
  it('an option pupils chose stays, one nobody chose goes', () => {
    const s = stand(EXAMPLES.answered());
    s.open('q2');
    fireEvent.click(s.node('q2').querySelector('[data-drop="3"]')!);
    expect(s.draft('q2').options).toHaveLength(4);
    expect(plain(s.node('q2').querySelector('[data-hold="closed"]'))).toContain('выбрали 2 ученика');
    fireEvent.click(s.node('q2').querySelector('[data-ok]')!);
    fireEvent.click(s.node('q2').querySelector('[data-drop="1"]')!);
    expect(s.draft('q2').options).toHaveLength(3);
  });
  it('the server keeps an option the page did not know was chosen: the caret is on it again', async () => {
    const { server, meta } = onServer(EXAMPLES.answered());
    const sheet = await openSheet({ meta, server });
    const s = stand(EXAMPLES.answered(), 1366, sheet.data);
    vi.spyOn(sheet.data, 'may').mockReturnValue(true);
    s.open(long('q2'), 'opt:3');
    fireEvent.click(s.node(long('q2')).querySelector('[data-drop="3"]')!);
    expect([s.draft(long('q2')).options.length, s.at()]).toEqual([3, 'opt:2']);
    await act(async () => { await sheet.data.save(); });
    expect(s.node(long('q2')).querySelector('[data-hold="closed"]')).not.toBeNull();
    expect([s.draft(long('q2')).options.length, s.at()]).toEqual([4, 'opt:3']);
    await sheet.close();
  });
  it('words wiped from such an option come back when the question is left, and it is said there why', () => {
    const s = stand(EXAMPLES.answered());
    s.open('q2', 'opt:3');
    s.type('opt:3', '');
    act(() => s.place.open(null));
    expect(s.draft('q2').options[3].text).toBe('(не)доумевать');
    const why = s.node('q2').querySelector<HTMLElement>('[data-hold="closed"]')!;
    expect(plain(why)).toContain('выбрали 2 ученика');
    fireEvent.click(why.querySelector('[data-ok]')!);
    // It stays at rest: the person is elsewhere already.
    expect([s.node('q2').querySelector('[data-hold]'), s.place.get().open]).toEqual([null, null]);
  });
});

describe('the other parts of the page', () => {
  const parts = () => example('Проба', [question('single', 'Первый', { options: ['да', 'нет'], correct: [0] }), { ...newBlock('text'), text: 'Читайте **внимательно**' }, { ...newBlock('video'), url: '' }]);
  it('a text is print at rest and its marks when it is open', () => {
    const s = stand(parts());
    expect(s.node('p1').querySelector('strong, b')!.textContent).toBe('внимательно');
    fireEvent.click(s.node('p1').querySelector('[data-to]')!);
    expect(s.field('text').value).toBe('Читайте **внимательно**');
    fireEvent.click(within(s.node('p1')).getByRole('button', { name: WORDS.part.aligns.center }));
    expect(s.data.get().doc.blocks[1]).toMatchObject({ align: 'center' });
  });
  it('a link that is no video stays in the field and never reaches the page', () => {
    const s = stand(parts());
    act(() => s.place.goTo('p2', 'url'));
    s.type('url', 'просто слова');
    expect(s.data.get().doc.blocks[2]).toMatchObject({ url: '' });
    expect(within(s.node('p2')).getByRole('alert')).toBeTruthy();
    s.type('url', 'https://youtu.be/dQw4w9WgXcQ');
    expect(s.data.get().doc.blocks[2]).toMatchObject({ url: expect.stringMatching(/^https:/) });
    expect(within(s.node('p2')).queryByRole('alert')).toBeNull();
  });
  it('«/» in an empty text: what is added takes its place', () => {
    const s = stand(example('Проба', [question('single', 'Первый', { options: ['да', 'нет'], correct: [0] }), { ...newBlock('text'), text: '' }]));
    act(() => s.place.goTo('p1', 'text'));
    s.key('/');
    fireEvent.click(within(screen.getByRole('menu')).getByRole('menuitem', { name: /Короткий ответ/ }));
    expect(s.ids()).toHaveLength(2);
    expect(s.data.get().questions.get(s.ids()[1])!.kind).toBe('short');
  });
});

describe('a menu of the question', () => {
  it('has the arrows at once, and gives the focus back', async () => {
    const s = stand(two());
    s.open('q1');
    const more = s.node('q1').querySelector<HTMLElement>('[data-more]')!;
    fireEvent.click(more);
    await act(async () => undefined);
    expect(screen.getByRole('menu').contains(document.activeElement)).toBe(true);
    expect(more.getAttribute('aria-expanded')).toBe('true');
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(document.activeElement).toBe(more);
  });
  it('«Место в тесте» moves the question to the number', () => {
    const s = stand(EXAMPLES.chemistry10());
    s.open('q1');
    fireEvent.click(s.node('q1').querySelector('[data-more]')!);
    const place = within(screen.getByRole('menu')).getByLabelText(/Номер места/);
    fireEvent.change(place, { target: { value: '3' } });
    fireEvent.keyDown(place, { key: 'Enter' });
    expect(s.data.get().numbers.get('q1')).toBe(3);
  });
  it('another kind keeps the words, and the way back keeps the mark', () => {
    const s = stand(two());
    s.open('q1');
    const pick = (name: RegExp) => { fireEvent.click(s.node('q1').querySelector('[data-pick]')!); fireEvent.click(within(screen.getByRole('menu')).getByRole('menuitemradio', { name })); };
    pick(/Порядок/);
    expect(s.data.get().questions.get('q1')!.kind).toBe('order');
    pick(/Один ответ/);
    expect(s.draft('q1')).toMatchObject({ correct: [0], options: [{ text: 'да' }, { text: 'нет' }] });
  });
});

describe('an exam', () => {
  it.each([1366, 390])('says neither «ученик» nor «тест», in its menus and hints too, at %i px', (width) => {
    const s = stand(EXAMPLES.exam(), width);
    const spoken = () => [document.body, ...document.querySelectorAll('[title], [aria-label], [placeholder]')]
      .flatMap((node, at) => (at === 0 ? [node.textContent] : ['title', 'aria-label', 'placeholder'].map((name) => node.getAttribute(name)))).join(' | ');
    for (const id of s.ids()) {
      if (!s.data.get().questions.has(id)) continue;
      s.open(id);
      for (const button of ['[data-more]', '[data-pick]']) {
        fireEvent.click(s.node(id).querySelector(button)!);
        expect(spoken()).not.toMatch(/ученик|тест/i);
        fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
      }
    }
  });
});

describe('a paste', () => {
  it('lines pasted into an option become options, with their mark', () => {
    const s = stand(two());
    s.open('q2', 'opt:2');
    expect(paste(document.activeElement!, 'а) 25\nб) 50*').defaultPrevented).toBe(true);
    expect(s.draft('q2')).toMatchObject({ correct: [3], options: [{ text: 'раз' }, { text: 'два' }, { text: '25' }, { text: '50' }] });
  });
  it('one question pasted into an empty one fills it', () => {
    const s = stand(two());
    s.open('q2', 'opt:3');
    s.key('Enter');
    const made = s.place.get().open!;
    paste(document.activeElement!, 'Какой газ нужен для горения?\nа) азот\nб) кислород\nОтвет: б');
    expect(s.draft(made)).toMatchObject({ stem: 'Какой газ нужен для горения?', correct: [1], options: [{ text: 'азот' }, { text: 'кислород' }] });
  });
  it('prose of a text part stays prose', () => {
    const s = stand(example('Проба', [{ ...newBlock('text'), text: '' }]));
    act(() => s.place.goTo('p1', 'text'));
    expect(paste(document.activeElement!, '1. Прочитайте текст?\n2. Ответьте на вопросы?').defaultPrevented).toBe(false);
  });
  it('ready questions that cannot be read now go to the window made for them', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline'); }));
    const s = stand(two());
    const text = '1. Сколько будет 2 + 2?\nа) 3\nб) 4*\n2. Сколько будет 3 + 3?\nа) 6*\nб) 7';
    paste(document.body, text);
    await vi.waitFor(() => expect(s.tools.openPaste).toHaveBeenCalledWith(text));
    vi.unstubAllGlobals();
  });
});

describe('back from another tab', () => {
  it('the question that was open is open again', () => {
    const s = stand(two());
    s.open('q2', 'opt:0');
    act(() => s.place.tab('look'));
    s.unmount();
    act(() => s.place.tab('write'));
    render(<Page data={s.data} place={s.place} tools={s.tools} pictures={createFakePictures(s.data, 0)} size={sheetSize(1366)} />);
    expect(s.place.get().open).toBe('q2');
  });
});

describe('after a drag', () => {
  const pointer = (type: string, y: number) => window.dispatchEvent(new MouseEvent(type, { clientX: 0, clientY: y }));
  const press = () => {
    let heard = false;
    document.body.addEventListener('click', () => { heard = true; }, { once: true });
    document.body.click();
    return heard;
  };
  it('its own click is none, and the next press is a press again, even when no click came', () => {
    vi.useFakeTimers();
    const acts = { moveItem: vi.fn() };
    const start = () => dragLine({ clientX: 0, clientY: 0, target: document.body } as never, 'q1', 0, { acts } as unknown as Room);
    start();
    pointer('pointermove', 40);
    pointer('pointerup', 40);
    expect(press()).toBe(false);
    vi.runAllTimers();
    expect(press()).toBe(true);
    start();
    pointer('pointermove', 40);
    pointer('pointerup', 40);
    vi.runAllTimers();
    expect(press()).toBe(true);
    // A press that never moved is no drag at all.
    start();
    pointer('pointerup', 0);
    expect(press()).toBe(true);
    vi.useRealTimers();
  });
});
