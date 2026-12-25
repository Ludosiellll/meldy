/** Text cut into plain words and formulas, without KaTeX: lectures draw the pieces, the games write them as text. */

/** A piece of a lecture fragment: plain text, or a formula written $…$ (inline) or $$…$$ (display). */
export interface TextPiece {
  kind: 'text' | 'math';
  value: string;
  display?: boolean;
  /** Punctuation right after a short inline formula, kept on its line: «$B$, $C$» never leaves «, C» at a line start. */
  tail?: string;
}

/** A formula this short stays on one line with the punctuation after it; a longer one keeps KaTeX's own breaks. */
const SHORT_FORMULA = 24;
const TRAILING_PUNCTUATION = /^[,.;:!?)\]»…]+/;

/** Moves the punctuation that follows a short inline formula into the formula's piece. */
function keepPunctuation(pieces: TextPiece[]): TextPiece[] {
  const out: TextPiece[] = [];
  for (let i = 0; i < pieces.length; i += 1) {
    const piece = pieces[i];
    const next = pieces[i + 1];
    const short = piece.kind === 'math' && !piece.display && piece.value.length <= SHORT_FORMULA;
    const tail = short && next?.kind === 'text' ? TRAILING_PUNCTUATION.exec(next.value)?.[0] : undefined;
    if (!tail || !next) {
      out.push(piece);
      continue;
    }
    out.push({ ...piece, tail });
    const rest = next.value.slice(tail.length);
    if (rest) out.push({ kind: 'text', value: rest });
    i += 1;
  }
  return out;
}

/** Where the formula opened before `from` closes: the next unescaped $, if it can close one; else -1. */
function inlineClose(text: string, from: number): number {
  // «$ 5» or «$» at the end opens nothing.
  if (from >= text.length || /\s|\$/.test(text[from])) return -1;
  for (let i = from; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === '\\') {
      i += 1;
      continue;
    }
    if (ch === '\n' && /^\n[ \t]*\n/.test(text.slice(i, i + 64))) return -1;
    if (ch !== '$') continue;
    // The next $ closes the formula or nothing: a space before it or a digit after it is money («5$ и 10$»).
    return /\s/.test(text[i - 1]) || /\d/.test(text[i + 1] ?? '') ? -1 : i;
  }
  return -1;
}

/** Where the display formula opened before `from` closes ($$), or -1. */
function displayClose(text: string, from: number): number {
  for (let i = from; i < text.length - 1; i += 1) {
    if (text[i] === '\\') {
      i += 1;
      continue;
    }
    if (text[i] === '$' && text[i + 1] === '$') return text.slice(from, i).trim() ? i : -1;
  }
  return -1;
}

/**
 * A fragment of the lecture cut into text and formulas. A page from the web keeps its formulas as LaTeX
 * («$\triangle ABC$», «${\frac {a}{c}}=…\quad…$»), and the fragment panel showed them raw while the конспект drew
 * them (QA 2026-10-11). A $ opens a formula only before a non-space, and the next $ closes it only after a
 * non-space and not before a digit — «цена 5$ и 10$» stays text.
 */
export function splitMath(text: string): TextPiece[] {
  if (!text.includes('$')) return [{ kind: 'text', value: text }];
  const pieces: TextPiece[] = [];
  let plain = '';
  const flush = () => {
    if (plain) pieces.push({ kind: 'text', value: plain });
    plain = '';
  };
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (ch === '\\') {
      plain += text.slice(i, i + 2);
      i += 2;
      continue;
    }
    if (ch === '$' && text[i + 1] === '$') {
      const close = displayClose(text, i + 2);
      if (close > 0) {
        flush();
        pieces.push({ kind: 'math', value: text.slice(i + 2, close), display: true });
        i = close + 2;
        continue;
      }
      plain += '$$';
      i += 2;
      continue;
    }
    if (ch === '$') {
      const close = inlineClose(text, i + 1);
      if (close > 0) {
        flush();
        pieces.push({ kind: 'math', value: text.slice(i + 1, close) });
        i = close + 1;
        continue;
      }
    }
    plain += ch;
    i += 1;
  }
  flush();
  return keepPunctuation(pieces);
}
