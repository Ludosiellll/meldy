/**
 * A piece of a test pasted into a line of the sheet: «а) 25 / б) 50», bare lines, one question with its options. It is
 * laid out here, at once and without a network. Several questions are read by the server (frame/readPaste.ts), which
 * knows many more ways to write a test: this file only tells the one from the other.
 */
import { LETTERS } from '../../containers/copyImport';
import { LIMITS } from '../../containers/keys/editorModel';

export interface PieceLine {
  text: string;
  /** Marked in the text: «верный *», «+ верный», «Ответ: б». */
  right: boolean;
}
export type Piece =
  /** Lines for the options, the items or the pairs from here on. */
  | { kind: 'lines'; lines: PieceLine[] }
  /** One question. Without options its answer is a word. */
  | { kind: 'one'; stem: string; lines: PieceLine[]; answer: string }
  /** Several questions, or one among lines that are no question: for the server. */
  | { kind: 'many' };

const NUMBER = /^(?:(?:вопрос|задание)\s*)?№?\s*(\d{1,4})\s*([.)])\s*(.+)$/i;
const LETTER = /^([*+]?)\s*([а-зa-h])\s*[.)]\s*(.+)$/i;
const DASH = /^[-–—•]\s+(.+)$/;
const ANSWER = /^(?:(?:правильный|верный)\s+)?ответ\s*[:\-–—]\s*(.+?)\.?$/i;
const KEYS = /^(?:правильные\s+|верные\s+)?(?:ответы|ключи?)(?![а-яё])/i;
const LATIN = 'ABCDEFGH';

function lineOf(words: string, before = ''): PieceLine {
  return { text: words.replace(/\s*[*+]$/, '').replace(/;$/, '').trim(), right: before !== '' || /\s*[*+]$/.test(words) };
}
const rowsOf = (raw: string) => raw.replace(/\r/g, '').split('\n').map((row) => row.replace(/\t/g, ' ').trim());

/** «а) 25», «1) 25», «- 25» or simply lines, all of one sort. Null: too many or too long to be options. */
export function pieceLines(raw: string): PieceLine[] | null {
  const rows = rowsOf(raw).filter(Boolean);
  if (rows.length < 2 || rows.length > LIMITS.optionsMax || rows.some((row) => row.length > LIMITS.option)) return null;
  if (rows.every((row) => LETTER.test(row))) return rows.map((row) => { const [, mark, , words] = LETTER.exec(row)!; return lineOf(words, mark); });
  if (rows.every((row) => NUMBER.test(row))) return rows.map((row) => lineOf(NUMBER.exec(row)![3]));
  if (rows.every((row) => DASH.test(row))) return rows.map((row) => lineOf(DASH.exec(row)![1]));
  return rows.map((row) => lineOf(row));
}

/** Which option an «Ответ: …» names: its letter, its number or its words. */
function named(answer: string, lines: readonly PieceLine[]): number[] {
  const whole = lines.findIndex((line) => line.text.toLowerCase() === answer.toLowerCase());
  if (whole >= 0) return [whole];
  return answer.split(/[,;\s]+/).map((part) => {
    if (/^\d$/.test(part)) return Number(part) - 1;
    const up = part.toUpperCase();
    return up.length !== 1 ? -1 : LETTERS.indexOf(up) >= 0 ? LETTERS.indexOf(up) : LATIN.indexOf(up);
  }).filter((at) => at >= 0 && at < lines.length);
}

/** What was pasted; null: words of the author's own, which go into the field as they are. */
export function readPiece(raw: string): Piece | null {
  const rows = rowsOf(raw);
  if (rows.filter(Boolean).length < 2) return null;
  let questions = 0;
  let stem = '';
  let answer = '';
  let lines: PieceLine[] = [];
  let mark = '';
  /** Some question has options, an answer or a key below: a poem or a list of rules has none of them. */
  let written = false;
  /** Numbered lines that ask: questions too, though their answers are still to be written. */
  let asks = true;
  /** Lines before the first question; and whether some line belongs nowhere: the server says such lines by name. */
  const lead: string[] = [];
  let odd = false;
  const begin = (words: string, sign: string) => { questions += 1; stem = words; answer = ''; lines = []; mark = sign; };
  const option = (line: PieceLine) => { lines.push(line); written = written || lines.length > 1; };
  rows.forEach((row, at) => {
    if (!row) return;
    if (KEYS.test(row)) { written = written || questions > 0; return; }
    const said = ANSWER.exec(row);
    if (said && questions) { answer = said[1].trim(); written = true; return; }
    const lettered = LETTER.exec(row);
    if (lettered) { if (questions) option(lineOf(lettered[3], lettered[1])); return; }
    const numbered = NUMBER.exec(row);
    if (numbered) {
      const n = Number(numbered[1]);
      // «1) …» under a question, counted from one, are its options; the next question has the sign of the first.
      if (questions && !answer && n === lines.length + 1 && (numbered[2] !== mark || (n === 1 && !lines.length))) option(lineOf(numbered[3]));
      else { begin(numbered[3], numbered[2]); asks = asks && /\?$/.test(row); }
      return;
    }
    const dashed = DASH.exec(row);
    if (dashed && questions) { option(lineOf(dashed[1])); return; }
    const next = rows.slice(at + 1).find(Boolean) ?? '';
    if (questions && !lines.length && !answer) stem += `\n${row}`;
    else if (/\?$/.test(row) || LETTER.test(next) || /^1\)/.test(next) || ANSWER.test(next)) { begin(row, ''); asks = false; }
    else if (questions) odd = true;
    else lead.push(row);
  });
  if (questions > 1 && (written || asks)) return { kind: 'many' };
  if (questions === 1 && (lines.length > 1 || answer)) {
    if (odd || (lead.length && mark)) return { kind: 'many' };
    stem = [...lead, stem].join('\n').trim();
    if (lines.length < 2) return { kind: 'one', stem, lines: [], answer };
    const right = new Set(answer ? named(answer, lines) : []);
    return { kind: 'one', stem, lines: lines.slice(0, LIMITS.optionsMax).map((line, at) => (right.has(at) ? { ...line, right: true } : line)), answer: '' };
  }
  const bare = pieceLines(raw);
  return bare && { kind: 'lines', lines: bare };
}
