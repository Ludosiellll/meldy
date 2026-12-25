import { render } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { RoundOptions } from './RoundBoard';

afterEach(() => vi.restoreAllMocks());

it('tells where the answers end, for the camera; once the right one is told, the picture stays put', () => {
  let height = 50;
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(() => height);
  vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockReturnValue(170);
  const belowRef = { current: 0 };
  const board = (options: string[], keys: number[] | null) => (
    <RoundOptions options={options} keys={keys} counts={null} pics={undefined} countRefs={{ current: [] }} belowRef={belowRef} />
  );
  const { rerender } = render(board(['а', 'б'], null));
  expect(belowRef.current).toBe(220);
  height = 114; // a second row
  rerender(board(['а', 'б', 'в'], null));
  expect(belowRef.current).toBe(284);
  height = 40;
  rerender(board(['а', 'б', 'в'], [1]));
  expect(belowRef.current).toBe(284);
});
