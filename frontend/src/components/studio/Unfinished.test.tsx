import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import Unfinished from './Unfinished';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it('says how many unfinished questions the new constructor holds, and gives their words', async () => {
  const writeText = vi.fn(async () => undefined);
  vi.stubGlobal('navigator', Object.create(navigator, { clipboard: { value: { writeText } } }));
  render(<Unfinished words={['Какая среда?\nкислая', 'Соедините']} />);
  expect(screen.getByText(/Недописанное из нового вида: 2/).tagName).toBe('SUMMARY');
  fireEvent.click(screen.getByRole('button', { name: 'Скопировать', hidden: true }));
  expect(writeText).toHaveBeenCalledWith('Какая среда?\nкислая\n\nСоедините');
  expect(await screen.findByText('Скопировано')).toBeTruthy();
});
it('is not there when there is nothing', () => {
  const { container } = render(<Unfinished words={[]} />);
  expect(container.childElementCount).toBe(0);
});
