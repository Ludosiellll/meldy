/**
 * A question's formulas as plain text for the games («$H_2SO_4$» → «H₂SO₄»). The constructor keeps a formula as LaTeX
 * between dollars; tests draw it with KaTeX, but a game writes its words on canvases too (signs in the 3D scene, the map
 * on the phone), in fitted lines and in labels for screen readers. So the text is changed once, where a game's data
 * comes in (live, duel, challenge, the movement room), and every screen shows the same.
 *
 * What has no Unicode sign stays readable in a line: «\frac{a+b}{2}» → «(a+b)/2», «\sqrt{x+1}» → «√(x+1)».
 */
import { repairFormula } from './mathEscapes';
import { splitMath } from './mathPieces';

const SUP: Record<string, string> = {
  0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹', '+': '⁺', '-': '⁻', '−': '⁻', '=': '⁼', '(': '⁽', ')': '⁾', n: 'ⁿ', i: 'ⁱ', '′': '′', '°': '°',
};
const SUB: Record<string, string> = {
  0: '₀', 1: '₁', 2: '₂', 3: '₃', 4: '₄', 5: '₅', 6: '₆', 7: '₇', 8: '₈', 9: '₉', '+': '₊', '-': '₋', '−': '₋', '=': '₌', '(': '₍', ')': '₎', a: 'ₐ', e: 'ₑ', i: 'ᵢ', j: 'ⱼ', k: 'ₖ', m: 'ₘ', n: 'ₙ', o: 'ₒ', p: 'ₚ', r: 'ᵣ', s: 'ₛ', t: 'ₜ', u: 'ᵤ', v: 'ᵥ', x: 'ₓ',
};

const SIGNS: Record<string, string> = {
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', varepsilon: 'ε', zeta: 'ζ', eta: 'η', theta: 'θ', vartheta: 'ϑ', iota: 'ι', kappa: 'κ', lambda: 'λ', mu: 'μ', nu: 'ν', xi: 'ξ', pi: 'π', rho: 'ρ', sigma: 'σ', tau: 'τ', upsilon: 'υ', phi: 'φ', varphi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω',
  Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Xi: 'Ξ', Pi: 'Π', Sigma: 'Σ', Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω',
  cdot: '·', times: '×', div: '÷', pm: '±', mp: '∓', ast: '*', circ: '°', bullet: '•', prime: '′',
  le: '≤', leq: '≤', leqslant: '≤', ge: '≥', geq: '≥', geqslant: '≥', ne: '≠', neq: '≠', approx: '≈', equiv: '≡', sim: '~', propto: '∝', ll: '≪', gg: '≫', lt: '<', gt: '>',
  infty: '∞', partial: '∂', nabla: '∇', sum: '∑', prod: '∏', int: '∫', angle: '∠', triangle: '△', perp: '⊥', parallel: '∥', degree: '°',
  in: '∈', notin: '∉', cup: '∪', cap: '∩', subset: '⊂', subseteq: '⊆', supset: '⊃', emptyset: '∅', varnothing: '∅', forall: '∀', exists: '∃', neg: '¬', lnot: '¬', land: '∧', wedge: '∧', lor: '∨', vee: '∨', oplus: '⊕', setminus: '∖',
  to: '→', rightarrow: '→', longrightarrow: '→', leftarrow: '←', gets: '←', Rightarrow: '⇒', implies: '⇒', Leftarrow: '⇐', leftrightarrow: '↔', rightleftharpoons: '⇌', Leftrightarrow: '⇔', iff: '⇔', uparrow: '↑', downarrow: '↓', mapsto: '↦',
  ldots: '…', dots: '…', cdots: '…', quad: ' ', qquad: ' ', colon: ':', mid: '|', vert: '|', lvert: '|', rvert: '|', langle: '⟨', rangle: '⟩', lbrace: '{', rbrace: '}', backslash: '\\', ell: 'ℓ', hbar: 'ℏ',
  sin: 'sin', cos: 'cos', tan: 'tan', tg: 'tg', cot: 'cot', ctg: 'ctg', arcsin: 'arcsin', arccos: 'arccos', arctan: 'arctan', arctg: 'arctg', log: 'log', ln: 'ln', lg: 'lg', exp: 'exp', lim: 'lim', max: 'max', min: 'min', det: 'det',
};
/** Names that need a space before a letter or a number that follows: «sin x», «log 5». */
const WORDS = new Set(['sin', 'cos', 'tan', 'tg', 'cot', 'ctg', 'arcsin', 'arccos', 'arctan', 'arctg', 'log', 'ln', 'lg', 'exp', 'lim', 'max', 'min', 'det']);
/** Wrappers whose argument is all that is left of them. */
const WRAPPERS = new Set(['text', 'mathrm', 'mathbf', 'mathit', 'mathsf', 'mathbb', 'mathcal', 'textbf', 'textit', 'textrm', 'operatorname', 'boldsymbol', 'bar', 'overline', 'underline', 'vec', 'overrightarrow', 'hat', 'widehat', 'tilde', 'dot', 'ddot', 'boxed', 'ce', 'mbox']);
/** Commands that only size or space. */
const SILENT = new Set(['left', 'right', 'big', 'Big', 'bigg', 'Bigg', 'bigl', 'bigr', 'Bigl', 'Bigr', 'displaystyle', 'textstyle', 'limits', 'nolimits', 'middle']);

/** A part that must be bracketed when it stands in a line: more than one term or factor. */
const compound = (s: string) => s.length > 1 && /[\s+\-−·×/±=]/.test(s);
const bracket = (s: string) => (compound(s) ? `(${s})` : s);

function raise(part: string, table: Record<string, string>, mark: '^' | '_'): string {
  const s = part.replace(/\s+/g, '');
  if (!s) return '';
  const signs = [...s].map((c) => table[c]);
  if (signs.every((c) => c !== undefined)) return signs.join('');
  return mark + ([...s].length > 1 && compound(s) ? `(${s})` : s);
}

class Reader {
  private i = 0;
  constructor(private readonly s: string) {}

  /** Everything up to the closing brace of the group, or to the end. */
  all(inGroup = false): string {
    let out = '';
    while (this.i < this.s.length) {
      const c = this.s[this.i];
      if (c === '}') {
        this.i += 1;
        if (inGroup) break;
        continue;
      }
      if (c === '^' || c === '_') {
        this.i += 1;
        out += c === '^' ? raise(this.argument(), SUP, '^') : raise(this.argument(), SUB, '_');
        continue;
      }
      const start = this.i;
      const part = this.atom();
      // «2\frac{1}{2}» is two and a half, «\sin x» keeps its space, «x\sin» gets one
      const glued = /[\p{L}\p{N}]$/u.test(out) && /^\s*\\(?:d|t)?frac/.test(this.s.slice(start));
      const word = /(?:^|[^\p{L}])(\p{L}+)$/u.exec(out)?.[1];
      const spaced = word !== undefined && WORDS.has(word) && this.after === word && /^[\p{L}\p{N}√]/u.test(part);
      out += (glued || spaced ? ' ' : '') + part;
      this.after = WORDS.has(part) ? part : part.trim() ? '' : this.after;
    }
    return out;
  }

  /** The function's name that came just before. */
  private after = '';

  private atom(): string {
    const c = this.s[this.i];
    this.i += 1;
    if (c === '{') return this.group();
    if (c === "'") return '′';
    if (c === '~') return ' ';
    if (c === '&') return ' ';
    if (c === '-') return '−';
    if (/\s/.test(c)) return ' ';
    if (c !== '\\') return c;
    const name = /^[A-Za-z]+/.exec(this.s.slice(this.i))?.[0];
    if (!name) {
      const sign = this.s[this.i] ?? '';
      this.i += 1;
      if (sign === '\\' || sign === ',' || sign === ';' || sign === ':' || sign === ' ') return ' ';
      return sign === '!' ? '' : sign;
    }
    this.i += name.length;
    if (SILENT.has(name)) {
      if (this.s[this.i] === '.') this.i += 1;
      return '';
    }
    if (name === 'begin' || name === 'end') {
      this.argument();
      return ' ';
    }
    if (/^[dtc]?frac$/.test(name)) {
      const top = this.argument();
      return `${bracket(top)}/${bracket(this.argument())}`;
    }
    if (name === 'sqrt') {
      const degree = /^\s*\[([^\]]*)\]/.exec(this.s.slice(this.i));
      if (degree) this.i += degree[0].length;
      const root = this.argument();
      const n = degree?.[1].trim() ?? '';
      const sign = n === '' || n === '2' ? '√' : n === '3' ? '∛' : n === '4' ? '∜' : `${raise(n, SUP, '^')}√`;
      return sign + (root.length > 1 && !/^\p{N}+$/u.test(root) ? `(${root})` : root);
    }
    if (WRAPPERS.has(name)) return this.argument(true);
    return SIGNS[name] ?? name;
  }

  private group(): string {
    const kept = this.after;
    this.after = '';
    const out = this.all(true);
    this.after = kept;
    return out;
  }

  /** The next group or single sign; `words`: a text keeps its spaces and hyphens. */
  private argument(words = false): string {
    while (/\s/.test(this.s[this.i] ?? '')) this.i += 1;
    if (this.i >= this.s.length) return '';
    if (words && this.s[this.i] === '{') {
      const end = this.s.indexOf('}', this.i);
      const plain = end < 0 ? '' : this.s.slice(this.i + 1, end);
      if (end >= 0 && !/[\\^_{]/.test(plain)) {
        this.i = end + 1;
        return plain;
      }
    }
    return this.atom().trim();
  }
}

/** One formula (without its dollars) as text. */
export function formulaText(latex: string): string {
  return new Reader(repairFormula(latex)).all().replace(/\s+/g, ' ').trim();
}

/** The text with every formula written as text; a text without one is returned as it is. */
export function gameText(text: string): string {
  if (!/\$[^\s]/.test(text)) return text;
  return splitMath(text)
    .map((p) => (p.kind === 'math' ? formulaText(p.value) + (p.tail ?? '') : p.value))
    .join('');
}

/** The fields that hold the teacher's words; a pupil's name or typed answer is never touched. */
const WORDED = new Set(['text', 'options', 'unit', 'explanation']);

/** A game's data with the formulas of its questions written as text. What has none is returned as it is. */
export function withGameText<T>(data: T, worded = false): T {
  if (typeof data === 'string') return (worded ? gameText(data) : data) as T;
  if (Array.isArray(data)) {
    const next = data.map((v) => withGameText(v, worded));
    return (next.some((v, i) => v !== data[i]) ? next : data) as T;
  }
  if (typeof data !== 'object' || data === null) return data;
  let out: Record<string, unknown> | null = null;
  for (const [key, value] of Object.entries(data)) {
    const next = withGameText(value, WORDED.has(key));
    if (next !== value) (out ??= { ...(data as Record<string, unknown>) })[key] = next;
  }
  return (out ?? data) as T;
}
