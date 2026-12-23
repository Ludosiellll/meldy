import { describe, expect, it } from 'vitest';
import { GHOST_PILL } from './tags';

/** Relative luminance of an sRGB colour (WCAG). */
function luminance(rgb: readonly number[]): number {
  const [r, g, b] = rgb.map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

describe('a ghost’s name', () => {
  it('is white on its pill with at least 7:1, whatever is behind it', () => {
    const [r, g, b, a] = GHOST_PILL;
    // white is the worst floor there can be
    const pill = [r, g, b].map((c) => c * a + (1 - a));
    expect(1.05 / (luminance(pill) + 0.05)).toBeGreaterThan(7);
  });
});
