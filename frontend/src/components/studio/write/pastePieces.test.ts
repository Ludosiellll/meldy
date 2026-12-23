import { describe, expect, it } from 'vitest';
import { pieceLines, readPiece } from './pastePieces';

const marked = (text: string) => {
  const piece = readPiece(text);
  return piece && piece.kind !== 'many' ? piece.lines.map((line) => line.text + (line.right ? '*' : '')).join('|') : piece?.kind ?? null;
};

describe('a piece pasted into a line', () => {
  it('lays out «а)», «1)», «-» and bare lines', () => {
    expect(marked('а) 25\nб) 50 *\nв) 75')).toBe('25|50*|75');
    expect(marked('1) 25\n2) 50')).toBe('25|50');
    expect(marked('- 25\n- 50')).toBe('25|50');
    expect(marked('25\n50\n75')).toBe('25|50|75');
    expect(marked('+а) да;\r\nб) нет;')).toBe('да*|нет');
  });

  it('leaves more lines than a question may have to the author', () => {
    expect(pieceLines(Array.from({ length: 9 }, (_, at) => `строка ${at}`).join('\n'))).toBeNull();
    expect(readPiece('одна строка')).toBeNull();
  });

  it('takes one question whole, with a number or without one', () => {
    expect(readPiece('Какой газ нужен для горения?\nа) азот\nб) кислород\nОтвет: б')).toEqual({ kind: 'one', stem: 'Какой газ нужен для горения?', answer: '', lines: [{ text: 'азот', right: false }, { text: 'кислород', right: true }] });
    expect(marked('1. Столица Франции?\n1) Лион\n2) Париж\nОтвет: Париж')).toBe('Лион|Париж*');
    expect(readPiece('Столица Франции?\nОтвет: Париж.')).toEqual({ kind: 'one', stem: 'Столица Франции?', lines: [], answer: 'Париж' });
    expect(readPiece('Прочитайте текст.\nКто его автор?\nа) Пушкин\nб) Гоголь *')).toMatchObject({ kind: 'one', stem: 'Прочитайте текст.\nКто его автор?' });
  });

  it('sees several questions, with options, with answers or only asked', () => {
    expect(readPiece('1. Два плюс два?\nа) 3\nб) 4\n2. Столица Франции?\nОтвет: Париж')?.kind).toBe('many');
    expect(readPiece('1. Первый\nа) да\nб) нет\n2. Второй\nа) да\nб) нет\nОтветы: 1-а, 2-б')?.kind).toBe('many');
    expect(readPiece('1. Что такое соль?\n2. Что такое кислота?')?.kind).toBe('many');
  });

  it('loses no line in silence: one that belongs nowhere is for the server to name', () => {
    expect(readPiece('Контрольная работа\n1. Кто автор?\nа) Пушкин\nб) Гоголь')?.kind).toBe('many');
    expect(readPiece('Кто автор?\nа) Пушкин\nб) Гоголь\nУдачи!')?.kind).toBe('many');
  });

  it('does not take a poem or a list of rules for questions', () => {
    expect(readPiece('Белеет парус одинокой\nВ тумане моря голубом!')?.kind).toBe('lines');
    expect(readPiece('1. Опишите опыт.\n2. Объясните результат.')?.kind).toBe('lines');
  });
});
