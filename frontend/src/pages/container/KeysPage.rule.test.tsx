import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import summaryJson from '../../../../contracts/container/summary.json';
import type { ContainerSummary, TestItem } from '../../types/container';

/**
 * «Вопросы и ключи» where pupils have met the questions (migration 20261223120000_constructor_drafts): every way of
 * changing or deleting one asks with the constructor's words, and nothing is changed or re-scored in silence.
 */
const api = vi.hoisted(() => ({
  changeItem: vi.fn(),
  deleteItems: vi.fn(),
  fetchTestPeople: vi.fn(),
  keysAi: vi.fn(),
  addItems: vi.fn(),
  reload: vi.fn(),
  state: { summary: null as unknown, items: null as unknown },
}));
vi.mock('../../api/containers', () => ({ keysAi: api.keysAi, addItems: api.addItems, keepKey: vi.fn(), fetchDoubts: vi.fn(async () => []) }));
vi.mock('../../api/itemRule', () => ({ changeItem: api.changeItem, deleteItems: api.deleteItems, fetchTestPeople: api.fetchTestPeople }));
vi.mock('../../lib/containers/hooks', () => ({
  useContainerData: () => ({
    data: { summary: api.state.summary, items: api.state.items, planInput: null, oralWithoutPoints: 0 },
    loading: false, offline: false, unavailable: false, error: null, gone: false, reload: api.reload,
  }),
}));

import KeysPage from './KeysPage';
import { EDITOR, KEYS } from '../../components/containers/copyImport';
import { item } from '../../components/containers/testkit/fixtures';

const BASE = summaryJson as unknown as ContainerSummary;
const ID = BASE.id;
const SUBJECT = BASE.subjects[0].id;
const CITY = item({ id: 'q-city', subject_id: SUBJECT, file_no: '3', topic: 1, stem: 'Столица Беларуси', options: ['Гродно', 'Минск', 'Брест'], correct: [1], key_source: 'manual' });
const BARE = item({ id: 'q-bare', subject_id: SUBJECT, file_no: '4', position: 2, topic: 1, stem: 'Столица Польши', options: ['Краков', 'Варшава'], correct: [], key_source: 'none' });

const NONE = { shown: 0, answered: 0, writing: 0, members: 0, chosen: 0 };
const saved = (more: object = {}) => ({ status: 'saved', id: 'q', rev: 2, content_rev: 7, rev_changed: true, doubts_resolved: 0, ai_key: false, points: 1, ...more });
const plain = (text: string | null | undefined) => (text ?? '').replace(/\u00a0/g, ' ');
const box = () => within(document.querySelector('.kr-box') as HTMLElement);
const said = () => plain(document.querySelector('.kr-box [role="status"]')?.textContent);
const buttons = () => [...document.querySelectorAll('.kr-box button')].map((button) => plain(button.textContent));
const pressed = () => api.changeItem.mock.calls.map(([id, patch, how]) => [id, patch, how.yes]);

async function open(no = '3', kind: 'exam' | 'test' = 'test') {
  api.state.summary = { ...BASE, kind, owner: { ...BASE.owner!, members: 0 } };
  render(
    <MemoryRouter initialEntries={[`/exams/c/${ID}/keys?s=${SUBJECT}&no=${no}`]}>
      <Routes>
        <Route path="/exams/c/:id/keys" element={<KeysPage />} />
      </Routes>
    </MemoryRouter>,
  );
  return screen.findByRole('article');
}
async function edit(no?: string) {
  fireEvent.click(within(await open(no)).getByRole('button', { name: KEYS.edit }));
  return screen.getByRole('form', { name: EDITOR.label });
}
const keep = (form: HTMLElement) => fireEvent.click(within(form).getByRole('button', { name: EDITOR.save }));
const option = (words: string) => screen.getByRole('button', { name: new RegExp(words) });

beforeEach(() => {
  api.state.items = new Map([CITY, BARE].map((one) => [one.id, { ...one }]));
  api.changeItem.mockReset().mockResolvedValue(saved());
  api.deleteItems.mockReset().mockImplementation(async (_: string, ids: string[]) => ({ status: 'deleted', ids }));
  api.fetchTestPeople.mockReset().mockResolvedValue({ writing: 0, items: [] });
  api.addItems.mockReset().mockResolvedValue([{ subject_id: SUBJECT, added: 1, in_container: 3, items: [{ ref: 'man:x', id: 'q-copy', position: 3 }] }]);
  api.keysAi.mockReset();
  api.reload.mockReset();
});
afterEach(() => cleanup());

describe('a right answer changed by a tap', () => {
  it('waits for a yes on the card; the new one is shown, «Ключ сейчас» does not contradict it', async () => {
    await open();
    api.changeItem.mockResolvedValue({ ...NONE, status: 'ask', what: 'key', answered: 12 });
    fireEvent.click(option('Гродно'));
    await waitFor(() => expect(said()).toBe('На вопрос уже ответили 12 учеников. С новым верным ответом их баллы изменятся.'));
    expect(buttons()).toEqual(['Поменять и пересчитать', 'Вернуть прежний ответ']);
    expect(option('Гродно')).toHaveAttribute('data-key');
    expect(screen.queryByText(/Ключ сейчас/)).toBeNull();
    api.changeItem.mockReset().mockResolvedValueOnce({ ...NONE, status: 'ask', what: 'key', answered: 12 }).mockResolvedValueOnce(saved());
    fireEvent.click(box().getByRole('button', { name: 'Поменять и пересчитать' }));
    expect(await screen.findByText('Ключ изменён. Баллы пересчитаны.')).toBeInTheDocument();
    expect(pressed()).toEqual([['q-city', { correct: [0] }, false], ['q-city', { correct: [0] }, true]]);
    expect(document.querySelector('.kr-box')).toBeNull();
    expect(screen.getByText('Ключ сейчас: А.')).toBeInTheDocument();
  });

  it('«Вернуть прежний ответ», or a tap on it, leaves everything as it was', async () => {
    await open();
    api.changeItem.mockResolvedValue({ ...NONE, status: 'ask', what: 'key', writing: 1 });
    fireEvent.click(option('Гродно'));
    await waitFor(() => expect(said()).toBe('Сейчас тест пишет 1 ученик. Его проверим по новому ответу.'));
    fireEvent.click(box().getByRole('button', { name: 'Вернуть прежний ответ' }));
    expect(document.querySelector('.kr-box')).toBeNull();
    expect(option('Минск')).toHaveAttribute('data-key');
    fireEvent.click(option('Брест'));
    await waitFor(() => expect(document.querySelector('.kr-box')).not.toBeNull());
    fireEvent.click(option('Минск'));
    expect(document.querySelector('.kr-box')).toBeNull();
    expect(api.changeItem.mock.calls.every(([, , how]) => how.yes === false)).toBe(true);
  });

  it('an exam has members, not pupils', async () => {
    await open('3', 'exam');
    api.changeItem.mockResolvedValue({ ...NONE, status: 'ask', what: 'key', answered: 1, members: 4 });
    fireEvent.click(option('Гродно'));
    await waitFor(() => expect(said()).toBe('На вопрос уже ответил 1 участник. С новым верным ответом его баллы изменятся. Этот вопрос учат 4 человека, у них он начнётся заново.'));
  });

  it('another tab moved the options: «Оставить моё» sends the same words, «Взять оттуда» shows theirs', async () => {
    await open();
    const theirs = { ...CITY, options: ['Минск', 'Гродно', 'Брест'], correct: [0], content_rev: 9 };
    api.changeItem.mockResolvedValueOnce({ status: 'changed', row: theirs });
    fireEvent.click(option('Гродно'));
    await waitFor(() => expect(said()).toBe('Этот вопрос поменяли в другой вкладке.'));
    expect(plain(document.querySelector('.kr-note')?.textContent)).toBe('Там: Столица Беларуси. Ответ: Минск');
    api.changeItem.mockResolvedValueOnce(saved());
    fireEvent.click(box().getByRole('button', { name: 'Оставить моё' }));
    await waitFor(() => expect(api.changeItem).toHaveBeenLastCalledWith('q-city', { correct: [1] }, { yes: false, seen: 9 }));
    expect(await screen.findByText('Ключ сейчас: Б.')).toBeInTheDocument();
    api.changeItem.mockResolvedValueOnce({ status: 'changed', row: { ...theirs, options: ['Минск', 'Брест'], content_rev: 11 } });
    fireEvent.click(option('Брест'));
    await waitFor(() => expect(buttons()).toEqual(['Оставить моё', 'Взять оттуда']));
    fireEvent.click(box().getByRole('button', { name: 'Взять оттуда' }));
    expect(screen.queryByRole('button', { name: /Гродно/ })).toBeNull();
    expect(screen.getByText('Ключ сейчас: А.')).toBeInTheDocument();
  });
});

describe('«Сохранить» in the editor', () => {
  it('asks in place of its buttons; «Вернуть прежний ответ» takes back the answer and keeps the words', async () => {
    const form = await edit();
    fireEvent.change(within(form).getByLabelText(EDITOR.stem), { target: { value: 'Столица Республики Беларусь' } });
    fireEvent.click(within(form).getByLabelText(EDITOR.right('Б')));
    fireEvent.click(within(form).getByLabelText(EDITOR.right('А')));
    api.changeItem.mockResolvedValue({ ...NONE, status: 'ask', what: 'key', answered: 2, writing: 1 });
    keep(form);
    await waitFor(() => expect(said()).toBe('На вопрос уже ответили 2 ученика, ещё 1 пишет. Всех проверим по новому ответу.'));
    expect(within(form).queryByRole('button', { name: EDITOR.cancel })).toBeNull();
    fireEvent.click(box().getByRole('button', { name: 'Вернуть прежний ответ' }));
    expect(within(form).getByLabelText(EDITOR.right('Б'))).toBeChecked();
    expect(within(form).getByLabelText(EDITOR.right('А'))).not.toBeChecked();
    api.changeItem.mockReset().mockResolvedValue(saved({ rev_changed: false }));
    keep(form);
    expect(await screen.findByText(KEYS.edited)).toBeInTheDocument();
    expect(pressed()).toEqual([['q-city', { stem: 'Столица Республики Беларусь' }, false]]);
  });

  it('a yes saves it all and says the points were counted anew', async () => {
    const form = await edit();
    fireEvent.click(within(form).getByLabelText(EDITOR.right('Б')));
    fireEvent.click(within(form).getByLabelText(EDITOR.right('А')));
    api.changeItem.mockImplementation(async (_: string, __: object, how: { yes: boolean }) => (how.yes ? saved() : { ...NONE, status: 'ask', what: 'key', answered: 2 }));
    keep(form);
    fireEvent.click(await screen.findByRole('button', { name: 'Поменять и пересчитать' }));
    expect(await screen.findByText('Сохранено. Баллы пересчитаны.')).toBeInTheDocument();
    expect(screen.queryByRole('form')).toBeNull();
  });

  it('an option somebody chose comes back, the reason is said, the corrected words are still there to save', async () => {
    const form = await edit();
    fireEvent.change(within(form).getByLabelText(EDITOR.option('А')), { target: { value: 'г. Гродно' } });
    fireEvent.click(within(form).getByRole('button', { name: EDITOR.removeOption('В') }));
    api.changeItem.mockResolvedValueOnce(saved({ rev_changed: false })).mockResolvedValueOnce({ ...NONE, status: 'closed', what: 'removed', answered: 9, chosen: 3 });
    keep(form);
    await waitFor(() => expect(said()).toBe('Этот вариант выбрали 3 ученика. Его можно исправить, но не убрать.'));
    expect(buttons()).toEqual(['Понятно']);
    expect(within(form).getByLabelText(EDITOR.option('В'))).toHaveValue('Брест');
    expect(document.querySelector('.kr-note')).toHaveTextContent('Вернули на место: Брест');
    fireEvent.click(box().getByRole('button', { name: 'Понятно' }));
    // the words went first and are saved: nothing is left
    expect(within(form).getByRole('button', { name: EDITOR.save })).toBeDisabled();
    fireEvent.click(within(form).getByRole('button', { name: EDITOR.cancel }));
    expect(screen.getByRole('button', { name: /г\. Гродно/ })).toBeInTheDocument();
  });

  it('two answers where one was: not after they answered, but a copy of it can be made', async () => {
    const form = await edit();
    fireEvent.click(within(form).getByLabelText(EDITOR.right('А')));
    api.changeItem.mockResolvedValue({ ...NONE, status: 'closed', what: 'kind', answered: 12 });
    keep(form);
    await waitFor(() => expect(said()).toBe('На вопрос уже ответили 12 учеников, поэтому вид не поменять. Можно сделать копию и поменять её.'));
    expect(within(form).getByLabelText(EDITOR.right('А'))).not.toBeChecked();
    fireEvent.click(box().getByRole('button', { name: 'Сделать копию' }));
    await waitFor(() => expect(api.addItems).toHaveBeenCalledTimes(1));
    expect(api.addItems.mock.calls[0][1][0]).toMatchObject({ stem: 'Столица Беларуси', kind: 'multiple', correct: [0, 1], file_no: '5', topic: 1 });
    await waitFor(() => expect(screen.queryByRole('form')).toBeNull());
  });

  it('typing after the question was asked takes it away: the answer would be about another draft', async () => {
    const form = await edit();
    fireEvent.click(within(form).getByLabelText(EDITOR.right('Б')));
    fireEvent.click(within(form).getByLabelText(EDITOR.right('А')));
    api.changeItem.mockResolvedValue({ ...NONE, status: 'ask', what: 'key', answered: 2 });
    keep(form);
    await waitFor(() => expect(document.querySelector('.kr-box')).not.toBeNull());
    fireEvent.change(within(form).getByLabelText(EDITOR.option('А')), { target: { value: 'Гродно!' } });
    expect(document.querySelector('.kr-box')).toBeNull();
    expect(within(form).getByRole('button', { name: EDITOR.save })).toBeEnabled();
  });

  it('no right answer where they have met it: it comes back, and why', async () => {
    const form = await edit();
    fireEvent.click(within(form).getByLabelText(EDITOR.right('Б')));
    api.changeItem.mockResolvedValue({ ...NONE, status: 'closed', what: 'no_key', answered: 21 });
    keep(form);
    await waitFor(() => expect(said()).toBe('На вопрос уже ответил 21 ученик. Без верного ответа его не сохранить.'));
    expect(within(form).getByLabelText(EDITOR.right('Б'))).toBeChecked();
  });
});

describe('«Удалить вопрос»', () => {
  const remove = async () => {
    fireEvent.click(within(await open()).getByRole('button', { name: 'Удалить вопрос' }));
    await waitFor(() => expect(document.querySelector('.kr-box')).not.toBeNull());
  };

  it('says once who answered it; the yes goes with the deletion', async () => {
    api.fetchTestPeople.mockResolvedValue({ writing: 0, items: [{ item_id: 'q-city', shown: 12, answered: 12, writing: 0, members: 0 }] });
    await remove();
    expect(said()).toBe('Удалить № 3? На него ответили 12 учеников. Их ответы пропадут, баллы пересчитаются.');
    expect(buttons()).toEqual(['Удалить', 'Оставить']);
    expect(box().getByRole('button', { name: 'Оставить' })).toHaveFocus();
    fireEvent.click(box().getByRole('button', { name: 'Удалить' }));
    await waitFor(() => expect(api.deleteItems).toHaveBeenCalledWith(ID, ['q-city'], true));
    await waitFor(() => expect(screen.queryByRole('article')).toBeNull());
  });

  it('not while they write', async () => {
    api.fetchTestPeople.mockResolvedValue({ writing: 3, items: [{ item_id: 'q-city', shown: 0, answered: 0, writing: 3, members: 0 }] });
    await remove();
    expect(said()).toBe('Сейчас тест пишут 3 ученика. Удалить вопрос можно, когда они закончат.');
    expect(buttons()).toEqual(['Понятно']);
    expect(api.deleteItems).not.toHaveBeenCalled();
  });

  it('nobody known, and the server knows better: it asks with the numbers', async () => {
    api.fetchTestPeople.mockRejectedValue(new Error('нет связи'));
    await remove();
    expect(said()).toBe('Удалить № 3? Ответы по нему пропадут.');
    api.deleteItems.mockResolvedValueOnce({ status: 'ask', what: 'delete', items: [{ item_id: 'q-city', shown: 1, answered: 1, writing: 0, members: 0 }] });
    fireEvent.click(box().getByRole('button', { name: 'Удалить' }));
    await waitFor(() => expect(said()).toBe('Удалить № 3? На него ответил 1 ученик. Его ответ пропадёт, баллы пересчитаются.'));
    expect(api.deleteItems).toHaveBeenLastCalledWith(ID, ['q-city'], false);
    fireEvent.click(box().getByRole('button', { name: 'Удалить' }));
    await waitFor(() => expect(api.deleteItems).toHaveBeenLastCalledWith(ID, ['q-city'], true));
  });
});

describe('«Подобрать ключи с ИИ»', () => {
  it('re-scores nobody in silence: the AI’s answer waits on the card, and the line says so', async () => {
    const card = await open('4');
    api.keysAi.mockResolvedValue({ results: [{ id: 'q-bare', correct: [1], agree: true, sure: 'high' }], units: 5, spent_questions: 1 });
    api.changeItem.mockResolvedValue({ ...NONE, status: 'ask', what: 'key', answered: 6 });
    fireEvent.click(screen.getByRole('button', { name: 'Подобрать ключи с ИИ' }));
    const line = await screen.findByText(/Не записан/);
    expect(plain(line.textContent)).toContain('Не записан 1 ключ от ИИ: нужно ваше решение — 1.');
    expect(api.changeItem.mock.calls).toEqual([['q-bare', { correct: [1], ai_key: true }, { yes: false, seen: null }]]);
    expect(within(card).getByRole('button', { name: /Варшава/ })).toHaveAttribute('data-key');
    expect(buttons()).toEqual(['Поменять и пересчитать', 'Вернуть как было']);
    api.changeItem.mockReset().mockResolvedValueOnce({ ...NONE, status: 'ask', what: 'key', answered: 6 }).mockResolvedValueOnce(saved({ ai_key: true }));
    fireEvent.click(box().getByRole('button', { name: 'Поменять и пересчитать' }));
    await waitFor(() => expect(pressed()).toEqual([['q-bare', { correct: [1], ai_key: true }, false], ['q-bare', { correct: [1], ai_key: true }, true]]));
  });
});
