// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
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

  it('«Что сделает Meldy» waits behind its line and opens and closes on a press', () => {
    pick();
    const line = screen.getByRole('button', { name: IMPORT.sideTitle });
    expect(line).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('region', { name: IMPORT.sideTitle })).toBeNull();
    fireEvent.click(line);
    expect(line).toHaveAttribute('aria-expanded', 'true');
    const region = screen.getByRole('region', { name: IMPORT.sideTitle });
    expect(region.querySelectorAll('p')).toHaveLength(IMPORT.side.length);
    expect(line).toHaveAttribute('aria-controls', region.id);
    fireEvent.click(line);
    expect(screen.queryByRole('region', { name: IMPORT.sideTitle })).toBeNull();
  });

  it('a narrow page and «Обновить из файла» have no such line, and their lede is not the small note', () => {
    pick({ side: false, title: 'Обновить из файла', lede: 'Загрузите новый файл предмета.' });
    expect(screen.queryByRole('button', { name: IMPORT.sideTitle })).toBeNull();
    expect(screen.getByText('Загрузите новый файл предмета.')).not.toHaveAttribute('data-note');
  });
});
