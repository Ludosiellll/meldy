import { Fragment, useMemo } from 'react';
import katex from 'katex';
import 'katex/dist/katex.min.css';
import { repairFormula } from '../../lib/mathEscapes';
import { splitMath, type TextPiece } from '../../lib/mathPieces';

export { splitMath, type TextPiece };

/** The first `limit` characters of the pieces, cut at a word and never inside a formula, with «…». */
export function shortenPieces(pieces: TextPiece[], limit: number): TextPiece[] {
  const out: TextPiece[] = [];
  let used = 0;
  for (const piece of pieces) {
    if (piece.kind === 'math') {
      // A formula is counted by its source: it is shown whole or not at all.
      const length = piece.value.length + 2 + (piece.tail?.length ?? 0);
      if (used + length > limit) break;
      out.push(piece);
      used += length;
      continue;
    }
    if (used + piece.value.length <= limit) {
      out.push(piece);
      used += piece.value.length;
      continue;
    }
    const head = piece.value.slice(0, limit - used).replace(/\s+\S*$/, '');
    if (head) out.push({ kind: 'text', value: head });
    break;
  }
  out.push({ kind: 'text', value: '…' });
  return out;
}

/** Limits for markup from a lecture: \rule{1pt}{199em} or \kern would stretch the slip (as in ConversationVisual). */
const KATEX_OPTIONS = { throwOnError: true, strict: 'ignore', trust: false, maxSize: 4, maxExpand: 50 } as const;

/** The formula as KaTeX HTML, or null when KaTeX cannot read it: then it is shown as it was written. */
export function formulaHtml(value: string, display = false): string | null {
  try {
    return katex.renderToString(repairFormula(value, display ? 'display' : 'inline'), { ...KATEX_OPTIONS, displayMode: display });
  } catch {
    return null;
  }
}

/** One formula of a fragment, drawn as the конспект draws its formulas. */
export function MathPiece({ piece }: { piece: TextPiece }) {
  const html = useMemo(() => formulaHtml(piece.value, piece.display), [piece.value, piece.display]);
  if (html === null) return <>{`${piece.display ? `$$${piece.value}$$` : `$${piece.value}$`}${piece.tail ?? ''}`}</>;
  const formula = <span className="sv-math" dangerouslySetInnerHTML={{ __html: html }} />;
  if (!piece.tail) return formula;
  return (
    <span className="sv-math-run" style={{ whiteSpace: 'nowrap' }}>
      {formula}
      {piece.tail}
    </span>
  );
}

/** A fragment's text with its formulas drawn. */
export default function MathText({ text }: { text: string }) {
  const pieces = useMemo(() => splitMath(text), [text]);
  return (
    <>
      {pieces.map((piece, index) =>
        piece.kind === 'math' ? <MathPiece key={index} piece={piece} /> : <Fragment key={index}>{piece.value}</Fragment>,
      )}
    </>
  );
}
