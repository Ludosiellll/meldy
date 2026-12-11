// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import FilePick from './FilePick';
import { IMPORT } from '../copyImport';

afterEach(() => cleanup());

const nothing = () => {};
const pick = (props: Partial<Parameters<typeof FilePick>[0]> = {}) =>
  render(<FilePick phone={false} side platform="other" onFiles={nothing} onText={nothing} {...props} />);
const flat = (text: string) => text.replace(/ /g, ' ');

describe('FilePick: the card of «Новый экзамен» (owner 11.12)', () => {
  it('says to drop the files here; one file per subject or one for all is a small note', () => {
    pick();
    expect(screen.getByRole('heading', { level: 2, name: 'Перетащите сюда файлы' })).toBeInTheDocument();
    const note = screen.getByText((_, node) => node?.tagName === 'P' && flat(node.textContent ?? '') === IMPORT.dropLede);
    expect(note).toHaveAttribute('data-note');
    expect(IMPORT.dropLede).toBe('Один файл на один предмет либо один файл на все предметы');
  });

  it('«Что сделает Meldy» stands beside the card, as before (owner 11.12: «верни справа»)', () => {
    pick();
    const side = screen.getByRole('complementary', { name: IMPORT.sideTitle });
    expect(side.querySelector('h3')).toHaveTextContent(IMPORT.sideTitle);
    expect(side.querySelectorAll('p')).toHaveLength(IMPORT.side.length);
    expect(screen.queryByRole('button', { name: IMPORT.sideTitle })).toBeNull();
  });

  it('a narrow page and «Обновить из файла» have no such column, and their lede is not the small note', () => {
    pick({ side: false, title: 'Обновить из файла', lede: 'Загрузите новый файл предмета.' });
    expect(screen.queryByRole('complementary', { name: IMPORT.sideTitle })).toBeNull();
    expect(screen.getByText('Загрузите новый файл предмета.')).not.toHaveAttribute('data-note');
  });
});
