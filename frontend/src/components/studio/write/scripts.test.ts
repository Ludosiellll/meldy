import { describe, expect, it } from 'vitest';
import { canScript, script } from './scripts';

describe('indexes and powers', () => {
  it('puts the chosen digits below or above the line and back', () => {
    expect(script('2', 'below')).toBe('₂');
    expect(script('-5', 'above')).toBe('⁻⁵');
    expect(script('₂', 'below')).toBe('2');
    expect(script('n', 'above')).toBe('ⁿ');
  });

  it('moves an index straight to a power', () => expect(script('₂', 'above')).toBe('²'));

  it('leaves letters as they are, so a whole formula may be chosen', () => {
    expect(script('CO2', 'below')).toBe('CO₂');
    expect(script('CO₂', 'below')).toBe('CO2');
  });

  it('is offered only where there is something to move', () => {
    expect(canScript('H2')).toBe(true);
    expect(canScript('м³')).toBe(true);
    expect(canScript('кислота')).toBe(false);
  });
});
