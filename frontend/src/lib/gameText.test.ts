import { describe, expect, it } from 'vitest';
import { formulaText, gameText, withGameText } from './gameText';

describe('formulaText: a formula written as text', () => {
  it.each([
    ['H_2SO_4', 'H₂SO₄'],
    ['Ca^{2+}', 'Ca²⁺'],
    ['SO_4^{2-}', 'SO₄²⁻'],
    ['\\mathrm{CO_2}', 'CO₂'],
    ['\\ce{H2O}', 'H2O'],
    ['x^2 + 2x - 3 = 0', 'x² + 2x − 3 = 0'],
    ['a_{n+1}', 'aₙ₊₁'],
    ['x^{a+b}', 'x^(a+b)'],
    ['v_{ср}', 'v_ср'],
    ['\\frac{1}{2}', '1/2'],
    ['2\\frac{1}{2}', '2 1/2'],
    ['\\frac{a+b}{2c}', '(a+b)/2c'],
    ['\\dfrac{m}{V}', 'm/V'],
    ['\\frac12', '1/2'],
    ['\\sqrt{16}', '√16'],
    ['\\sqrt{x+1}', '√(x+1)'],
    ['\\sqrt[3]{8}', '∛8'],
    ['\\sin x', 'sin x'],
    ['\\sin^2 x + \\cos^2 x = 1', 'sin² x + cos² x = 1'],
    ['\\left(\\frac{1}{2}\\right)^2', '(1/2)²'],
    ['90^\\circ', '90°'],
    ['90^{\\circ}', '90°'],
    ['9{,}8\\ \\text{м/с}^2', '9,8 м/с²'],
    ['2H_2 + O_2 \\rightarrow 2H_2O', '2H₂ + O₂ → 2H₂O'],
    ['a \\le b \\cdot \\pi', 'a ≤ b · π'],
    ['\\vec{F} = m\\vec{a}', 'F = ma'],
    ['5\\%', '5%'],
  ])('%s → %s', (latex, text) => {
    expect(formulaText(latex)).toBe(text);
  });

  it('a broken formula gives its words, never an error', () => {
    for (const s of ['\\frac{1', 'x^', '_', '}}', '\\', '\\sqrt', '\\left', '{{a}']) expect(typeof formulaText(s)).toBe('string');
    expect(formulaText('\\unknown x')).toBe('unknown x');
  });
});

describe('gameText: only what stands between dollars changes', () => {
  it('words, money and a formula with punctuation', () => {
    expect(gameText('Формула $H_2SO_4$, а не $HCl$.')).toBe('Формула H₂SO₄, а не HCl.');
    expect(gameText('цена 5$ и 10$')).toBe('цена 5$ и 10$');
    expect(gameText('file_name и 2^3')).toBe('file_name и 2^3');
  });
});

describe('withGameText: the questions of a game, not its people', () => {
  it('stems, options, the unit and the explanation; names and typed answers stay', () => {
    const state = {
      question: { text: '$x^2$', options: ['$x_1$', 'нет'], unit: '$м/с^2$' },
      me: { name: '$a_1$', typed: '$b_1$' },
      items: [{ text: 'т', explanation: 'так как $a_1$' }],
    };
    expect(withGameText(state)).toEqual({
      question: { text: 'x²', options: ['x₁', 'нет'], unit: 'м/с²' },
      me: { name: '$a_1$', typed: '$b_1$' },
      items: [{ text: 'т', explanation: 'так как a₁' }],
    });
    expect(state.question.text).toBe('$x^2$');
  });

  it('data without formulas is the same object', () => {
    const state = { question: { text: 'а', options: ['б'] }, n: [1, null] };
    expect(withGameText(state)).toBe(state);
    expect(withGameText(null)).toBeNull();
  });
});
