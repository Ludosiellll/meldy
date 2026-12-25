import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import MiniStudio from './MiniStudio';
import { EXAMPLE } from './copy3';
import { MOST_QUESTIONS } from './miniModel';

afterEach(cleanup);

const pupil = () => within(document.querySelector('.ms-take') as HTMLElement);
const question = (n: number) => within(screen.getByRole('group', { name: `Вопрос ${n}` }));
const count = () => screen.queryAllByRole('group', { name: /^Вопрос \d+$/ }).length;
const press = (name: string | RegExp, where: Pick<typeof screen, 'getByRole'> = screen) => fireEvent.click(where.getByRole('button', { name }));
const type = (text: string) => fireEvent.change(document.activeElement!, { target: { value: text } });
const enter = () => fireEvent.keyDown(document.activeElement!, { key: 'Enter' });

describe('the small constructor on the landing', () => {
  it('waits for one press on a letter, and the question appears on the pupil’s phone', () => {
    render(<MiniStudio />);
    expect(screen.getByText('Нажмите на букву верного ответа')).toBeInTheDocument();
    expect(pupil().queryByText(EXAMPLE.testStem)).toBeNull();
    expect(pupil().getByText(/^Вопрос\s2 появится здесь/)).toBeInTheDocument();
    press('Вариант Б верный');
    expect(pupil().getByText(EXAMPLE.testStem)).toBeInTheDocument();
    expect(pupil().queryByText(/появится здесь/)).toBeNull();
    expect(screen.queryByText('Нажмите на букву верного ответа')).toBeNull();
  });

  it('is written with the keyboard: Enter leads from the question to its options, and from an empty last one to the next', () => {
    render(<MiniStudio />);
    press('Вопрос');
    expect(count()).toBe(3);
    type('Сколько будет 2 + 2?');
    for (const text of ['Три', 'Четыре', 'Пять']) { enter(); type(text); }
    enter();
    expect(document.activeElement).toBe(question(3).getByLabelText('Вариант Г'));
    enter();
    expect(count()).toBe(4);
    expect(document.activeElement).toBe(question(4).getByLabelText('Вопрос'));
    // The empty option is gone; a letter marks the answer of a question at rest that has none.
    expect(question(3).queryByRole('button', { name: 'Вариант Г верный' })).toBeNull();
    press('Вариант Б верный', question(3));
    expect(pupil().getByText('Сколько будет 2 + 2?')).toBeInTheDocument();
  });

  it('a stray press on a question at rest does not change its answer', () => {
    render(<MiniStudio />);
    press('Неверно', question(1));
    expect(question(1).getByRole('button', { name: 'Верно' })).toHaveAttribute('aria-pressed', 'true');
    press('Неверно', question(1));
    expect(question(1).getByRole('button', { name: 'Неверно' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('removing an option keeps the mark on the right one', () => {
    render(<MiniStudio />);
    press('Вариант Б верный');
    press('Убрать вариант А');
    expect(question(2).getByLabelText('Вариант А')).toHaveValue('Вырастет');
    expect(screen.getByRole('button', { name: 'Вариант А верный' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('points, moving and removing', () => {
    render(<MiniStudio />);
    press('Добавить балл');
    expect(screen.getByText(/^2\sбалла$/)).toBeInTheDocument();
    press('Поднять вопрос');
    expect(screen.getByText('Теперь это вопрос 1.')).toBeInTheDocument();
    expect(question(1).getByLabelText('Вопрос')).toHaveValue(EXAMPLE.testStem);
    press('Удалить вопрос');
    expect(count()).toBe(1);
    expect(screen.getByText('Вопрос 1 удалён.')).toBeInTheDocument();
  });

  it('ready questions come at once, and the page says when it is full', () => {
    render(<MiniStudio />);
    press('Вставить готовые вопросы');
    expect(count()).toBe(5);
    expect(screen.getByText('Добавлено: 3 вопроса.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Вставить готовые вопросы' })).toBeNull();
    for (let i = 5; i <= MOST_QUESTIONS; i += 1) press('Верно или неверно');
    expect(count()).toBe(MOST_QUESTIONS);
    expect(screen.getByText(/^Здесь помещается 8 вопросов\./)).toBeInTheDocument();
  });

  it('the pupil answers and gets a result by points', () => {
    render(<MiniStudio />);
    press('Вариант Б верный');
    press('Добавить балл');
    press('Короткий ответ');
    type('Столица Франции?');
    enter();
    type('Париж');
    fireEvent.click(pupil().getByLabelText('Верно'));
    fireEvent.click(pupil().getByLabelText('Снизится'));
    fireEvent.change(pupil().getByLabelText('Ваш ответ'), { target: { value: ' париж ' } });
    press('Завершить', pupil());
    expect(pupil().getByText(/^2 из\s3$/)).toBeInTheDocument();
    expect(pupil().getByText(/^2 из\s4\sбаллов, это 50\s%$/)).toBeInTheDocument();
    expect(pupil().getByText('Хороший результат')).toBeInTheDocument();
    press('Пройти ещё раз', pupil());
    expect(pupil().getByLabelText('Верно')).not.toBeChecked();
  });

  it('the name and the look are the pupil’s too', () => {
    const { container } = render(<MiniStudio />);
    const studio = container.querySelector('.ms') as HTMLElement;
    fireEvent.change(screen.getByLabelText('Название теста'), { target: { value: 'Мой тест' } });
    expect(pupil().getByText('Мой тест')).toBeInTheDocument();
    press('Зелёный');
    expect(studio.style.getPropertyValue('--ms-acc')).toBe('#1f8a4c');
    press('С засечками');
    expect(studio.dataset.font).toBe('serif');
    press('Картинка');
    expect(studio.dataset.bg).toBe('image');
  });

  it('what was added is brought into view inside the sheet, never by scrolling the landing', () => {
    const { container } = render(<MiniStudio />);
    const sheet = container.querySelector('.ms-sheet') as HTMLElement;
    const page = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
    const scrolled = vi.fn();
    sheet.scrollTo = scrolled as unknown as HTMLElement['scrollTo'];
    Object.defineProperty(sheet, 'scrollTop', { configurable: true, value: 40 });
    // the sheet shows 0…400 px; the questions are 130 px tall, 10 px apart, the first at 100
    const box = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function rect(this: HTMLElement) {
      if (this === sheet) return DOMRect.fromRect({ x: 0, y: 0, width: 500, height: 400 });
      return DOMRect.fromRect({ x: 0, y: 100 + [...sheet.querySelectorAll('.ms-q')].indexOf(this) * 140, width: 460, height: 130 });
    });
    press('Вопрос');
    expect(scrolled).toHaveBeenCalledWith({ top: 40 + 110 + 12, behavior: 'smooth' });
    expect(page).not.toHaveBeenCalled();
    box.mockRestore();
    page.mockRestore();
  });
});
