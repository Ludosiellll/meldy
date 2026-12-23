import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sheetSize, type PictureNote, type SheetPictures } from '../../../types/sheet';
import type { TestDoc } from '../../../types/testDoc';
import { sheetWords } from '../copySheet';
import { STUDIO } from '../copyStudio';
import { createPlace } from '../frame/place';
import { EXAMPLES } from '../testkit/examples';
import { createFakeSheet } from '../testkit/fakeSheet';
import Look from './Look';
import View from './View';

const plain = (words: string | null | undefined) => (words ?? '').replace(/\u00a0/g, ' ');
const button = (name: string | RegExp, inside: HTMLElement = document.body) => within(inside).getByRole('button', { name: (words) => (typeof name === 'string' ? plain(words) === name : name.test(plain(words))) });
const press = (name: string | RegExp) => fireEvent.click(button(name));
const page = () => plain(document.querySelector('.kl-page')?.textContent);

/** The uploader's part, played by hand. */
function pictures() {
  let notes: ReadonlyMap<string, PictureNote> = new Map();
  const heard = new Set<() => void>();
  const made = { get: () => notes, subscribe: (listener: () => void) => { heard.add(listener); return () => heard.delete(listener); }, pick: vi.fn(), take: vi.fn(), urlOf: (path: string) => `url/${path}` } satisfies SheetPictures;
  return { ...made, note: (key: string, note: PictureNote | null) => act(() => { notes = note ? new Map([[key, note]]) : new Map(); for (const listener of heard) listener(); }) };
}
function show(doc: (doc: TestDoc) => TestDoc = (now) => now, made = EXAMPLES.chemistry10(), width = 1366) {
  const data = createFakeSheet({ ...made, doc: doc(made.doc) }, { pause: 0 });
  const place = createPlace(data);
  const files = pictures();
  const look = () => render(<Look data={data} place={place} pictures={files} size={sheetSize(width)} />);
  return { data, place, files, look, view: look(), theme: () => data.get().doc.theme, bands: () => data.get().doc.results.bands };
}

beforeEach(() => vi.stubGlobal('scrollTo', () => {}));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('«Страница теста»', () => {
  it('puts a ready look on the whole page, one step of the history', () => {
    const { data, theme } = show();
    const was = theme();
    press('Книжная');
    expect(theme().font).toBe('serif');
    expect(button('Книжная').getAttribute('aria-pressed')).toBe('true');
    act(() => data.undo());
    expect(theme()).toEqual(was);
  });

  it('says it when an own colour had to be moved', () => {
    const { theme } = show();
    fireEvent.change(screen.getByLabelText('Свой цвет'), { target: { value: '#ffee00' } });
    expect(theme().accent).not.toEqual({ custom: '#ffee00' });
    expect(screen.getByText(/Цвет чуть поправили/)).toBeTruthy();
    press('Синий');
    expect(theme().accent).toBe('blue');
  });

  it('takes the code of a background, and puts back half of one', () => {
    const { theme } = show();
    fireEvent.click(within(screen.getByRole('group', { name: 'Фон' })).getByRole('button', { name: 'Цвет' }));
    const code = document.querySelector<HTMLInputElement>('.kl-code')!;
    fireEvent.change(code, { target: { value: 'E8F' } });
    fireEvent.keyDown(code, { key: 'Enter' });
    expect(theme().background).toEqual({ kind: 'color', color: '#ee88ff' });
    fireEvent.change(code, { target: { value: 'E8' } });
    fireEvent.blur(code);
    expect(code.value).toBe('#ee88ff');
  });

  it('leaves the background as it was until there is a picture', () => {
    const { theme, files } = show();
    press('Картинка');
    expect(theme().background.kind).toBe('plain');
    press('Загрузить свою');
    expect(files.pick).toHaveBeenCalledWith({ kind: 'background' });
    press('Мягкий');
    expect(screen.queryByText('Загрузить свою')).toBeNull();
  });

  it('shows a cover on its way, why it did not come, and the one that did', () => {
    const { data, files } = show();
    press('Загрузить картинку');
    expect(files.pick).toHaveBeenCalledWith({ kind: 'cover', blockId: 'cover' });
    files.note('cover:cover', { stage: 'upload', url: 'blob:1' });
    expect(screen.getByRole('progressbar')).toBeTruthy();
    const again = vi.fn();
    files.note('cover:cover', { failed: sheetWords(false).picture.failed, url: 'blob:1', again });
    press('Ещё раз');
    expect(again).toHaveBeenCalled();
    files.note('cover:cover', null);
    act(() => data.setHead({ image: 'a.png' }));
    press('Убрать');
    expect(data.get().doc.blocks.find((block) => block.type === 'cover')?.image).toBeNull();
  });

  it('takes a picture dropped on its place or pasted on the page', () => {
    const { files } = show();
    const file = new File(['x'], 'a.png', { type: 'image/png' });
    const spot = document.querySelector('.kl-spot')!;
    fireEvent.drop(spot, { dataTransfer: { types: ['Files'], files: [file], items: [] } });
    expect(files.take).toHaveBeenCalledWith({ kind: 'cover', blockId: 'cover' }, file);
    const paste = Object.assign(new Event('paste', { bubbles: true, cancelable: true }), { clipboardData: { files: [file] } });
    fireEvent(document.body, paste);
    expect(files.take).toHaveBeenCalledTimes(2);
  });

  it('gives a pasted picture to the background while one is being chosen, and to the message one writes in', () => {
    const { files } = show();
    const file = new File(['x'], 'a.png', { type: 'image/png' });
    press('Картинка');
    fireEvent(document.body, Object.assign(new Event('paste', { bubbles: true, cancelable: true }), { clipboardData: { files: [file] } }));
    expect(files.take).toHaveBeenLastCalledWith({ kind: 'background' }, file);
    press('После теста');
    press('Добавить сообщение');
    fireEvent.paste(screen.getByLabelText('Заголовок'), { clipboardData: { files: [file] } });
    expect(files.take).toHaveBeenLastCalledWith({ kind: 'band', index: 0 }, file);
    expect(files.take).toHaveBeenCalledTimes(2);
  });

  it('changes how the questions go, and says what «Страницами» needs', () => {
    const { data } = show();
    press('Страницами');
    expect(data.get().doc.layout).toBe('pages');
    expect(screen.getByText(/Поставьте на лист/)).toBeTruthy();
  });

  it('keeps the focus on what was pressed while the page beside it is drawn anew', () => {
    show();
    const all = button('Все сразу');
    all.focus();
    fireEvent.click(all);
    expect(document.activeElement).toBe(all);
  });

  it('has a page to try a colour on in an empty test', () => {
    show(undefined, EXAMPLES.empty());
    expect(page()).toContain(plain(STUDIO.sampleStem));
  });
});

describe('«После теста»', () => {
  const two = (doc: TestDoc): TestDoc => ({ ...doc, results: { cta: null, bands: [{ from: 0, to: 49, title: 'Стоит повторить', text: '', image: null }, { from: 50, to: 100, title: 'Хорошо', text: '', image: null }] } });

  it('shows the message of the result the slider stands on', () => {
    show(two);
    press('После теста');
    expect(page()).toContain('Хорошо');
    fireEvent.change(screen.getByLabelText('Какой результат показать'), { target: { value: '20' } });
    expect(page()).toContain('Стоит повторить');
    const got = plain(document.querySelector('.kl-got')?.textContent).match(/\d+ %/)![0];
    expect(page()).toContain(got);
  });

  it('brings the slider to the message one writes in', () => {
    show(two);
    press('После теста');
    fireEvent.focus(screen.getAllByLabelText('Заголовок')[0]);
    expect(page()).toContain('Стоит повторить');
  });

  it('moves a border when its field is left', () => {
    const { bands } = show(two);
    press('После теста');
    const from = screen.getByLabelText('От какого процента');
    fireEvent.change(from, { target: { value: '70' } });
    expect(bands()[0].to).toBe(49);
    fireEvent.blur(from);
    expect(bands().map((band) => [band.from, band.to])).toEqual([[0, 69], [70, 100]]);
  });

  it('adds a message with the caret in it and takes one away', () => {
    const { bands } = show();
    press('После теста');
    press('Добавить сообщение');
    expect(document.activeElement).toBe(screen.getByLabelText('Заголовок'));
    press('Убрать сообщение');
    expect(bands()).toEqual([]);
  });

  it('puts the button on the page when it has its words and an address', () => {
    const { data } = show();
    press('После теста');
    fireEvent.change(screen.getByLabelText('Надпись на кнопке'), { target: { value: 'К материалам' } });
    const url = screen.getByLabelText('Ссылка кнопки');
    fireEvent.focus(url);
    fireEvent.change(url, { target: { value: 'meldy.ru/x' } });
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.blur(url);
    expect(data.get().doc.results.cta).toEqual({ label: 'К материалам', url: 'https://meldy.ru/x' });
    fireEvent.change(url, { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('Надпись на кнопке'), { target: { value: '' } });
    expect(data.get().doc.results.cta).toBeNull();
  });

  it('is there again after «Вопросы»', () => {
    const { view, look } = show();
    press('После теста');
    view.unmount();
    look();
    expect(button('После теста').getAttribute('aria-pressed')).toBe('true');
  });

  it('speaks of a participant in an exam', () => {
    const { view } = show(undefined, EXAMPLES.exam());
    press('После экзамена');
    press('Добавить сообщение');
    expect(plain(view.container.querySelector('.kl-side')?.textContent)).not.toMatch(/учени|тест/i);
    expect(plain(view.container.querySelector('.kl-tools')?.textContent)).toContain('Участник');
  });
});

describe('«Посмотреть»', () => {
  const open = (layout: TestDoc['layout'], at: string | null = 'q6', made = EXAMPLES.chemistry10()) => {
    const data = createFakeSheet({ ...made, doc: { ...made.doc, layout } }, { pause: 0 });
    const onClose = vi.fn();
    const from = document.body.appendChild(document.createElement('button'));
    from.focus();
    const view = render(<View data={data} at={at} onClose={onClose} />);
    return { data, onClose, from, view };
  };

  it.each(['one_by_one', 'one_page', 'pages'] as const)('opens on the question one was at (%s)', (layout) => {
    const { data, from, view } = open(layout);
    expect(page()).toContain(plain(data.get().questions.get('q6')!.draft.stem));
    if (layout === 'one_by_one') expect(page()).toContain('6 из 10');
    expect(document.activeElement).toBe(button('Вернуться к тесту'));
    view.unmount();
    expect(document.activeElement).toBe(from);
    from.remove();
  });

  it('is closed by the button and by Escape', () => {
    const { onClose } = open('one_page');
    press('Вернуться к тесту');
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('goes to the end by the author’s own keys and starts again', () => {
    open('one_by_one', 'q10');
    fireEvent.click(screen.getByText(/Водород/));
    press(/^Завершить/);
    expect(page()).toMatch(/1 из \d+ балл/);
    press(/ещё раз/i);
    expect(page()).toContain('1 из 10');
  });

  it('says that there is nothing to look at yet', () => {
    open('one_by_one', null, EXAMPLES.empty());
    expect(screen.getByText(/ни одного готового вопроса/)).toBeTruthy();
  });
});
