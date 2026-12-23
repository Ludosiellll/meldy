/**
 * Indexes and powers typed on the sheet: H₂SO₄, м³, 10⁻⁵. They are plain characters, so a pupil, a file and a search see
 * them with nothing drawn; a formula with a fraction or a root is written as before, between «$».
 */
const PLAIN = '0123456789+-=()';
const pairs = (signs: string, from = PLAIN) => new Map([...signs].map((sign, at) => [[...from][at], sign] as const));
const MAPS = { below: pairs('₀₁₂₃₄₅₆₇₈₉₊₋₌₍₎'), above: pairs('⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾ⁿ', `${PLAIN}n`) };
const BACK = new Map(Object.values(MAPS).flatMap((map) => [...map].map(([plain, sign]) => [sign, plain] as const)));

export type ScriptPlace = keyof typeof MAPS;

/** Whether the chosen words hold a sign that can go below or above the line, or stands there already. */
export const canScript = (words: string): boolean => [...words].some((sign) => MAPS.above.has(sign) || BACK.has(sign));

/** The chosen signs below or above the line; a second press puts them back on it. The length stays the same. */
export function script(words: string, place: ScriptPlace): string {
  const signs = [...words];
  const own = new Set(MAPS[place].values());
  const off = signs.some((sign) => own.has(sign));
  return signs.map((sign) => {
    const plain = BACK.get(sign) ?? sign;
    return off ? (own.has(sign) ? plain : sign) : (MAPS[place].get(plain) ?? sign);
  }).join('');
}
