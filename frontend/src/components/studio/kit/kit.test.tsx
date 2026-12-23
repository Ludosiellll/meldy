import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { typed } from '../../../lib/studio/sheetModel';
import { EXAMPLES } from '../testkit/examples';
import { createFakeSheet } from '../testkit/fakeSheet';
import { Menu, type MenuItem } from './Menu';
import { useSheet } from './useSheet';

afterEach(() => cleanup());

function Opened({ parts, phone = false }: { parts: ReadonlyArray<readonly MenuItem[]>; phone?: boolean }) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  return (
    <>
      <button type="button" onClick={(event) => setAnchor(event.currentTarget)}>Ещё</button>
      {anchor ? <Menu anchor={anchor} title="Ещё" parts={parts} phone={phone} onClose={() => setAnchor(null)} /> : null}
    </>
  );
}
const item = (words: string, more: Partial<MenuItem> = {}): MenuItem => ({ key: words, words, act: () => {}, ...more });
const press = (key: string) => fireEvent.keyDown(document.activeElement!, { key });

describe('the menu', () => {
  it('goes over its items by the arrows, passes one that is off, and gives the focus back', () => {
    render(<Opened parts={[[item('Выше', { off: true }), item('Ниже')], [item('Копия'), item('Удалить')]]} />);
    const button = screen.getByRole('button', { name: 'Ещё' });
    fireEvent.click(button);
    expect(screen.getByRole('menuitem', { name: 'Ниже' })).toBe(document.activeElement);
    press('ArrowDown');
    expect(document.activeElement).toHaveTextContent('Копия');
    press('End');
    press('ArrowDown');
    expect(document.activeElement).toHaveTextContent('Ниже');
    press('Escape');
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(button);
  });

  it('closes before it acts, so that the act may take the focus further; a switch leaves it open', () => {
    const act1 = vi.fn(() => expect(screen.getByRole('button', { name: 'Ещё' })).toBe(document.activeElement));
    const flip = vi.fn();
    render(<Opened parts={[[item('Копия', { act: act1 }), item('Обязательный', { on: false, act: flip })]]} />);
    fireEvent.click(screen.getByRole('button', { name: 'Ещё' }));
    fireEvent.click(screen.getByRole('menuitemcheckbox', { name: 'Обязательный' }));
    expect(flip).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Копия' }));
    expect(act1).toHaveBeenCalledOnce();
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('takes the focus once it is seen: what is hidden cannot hold it', () => {
    const unseen: string[] = [];
    const onFocus = (event: FocusEvent) => unseen.push((event.target as HTMLElement).closest<HTMLElement>('[role="menu"]')?.style.visibility ?? '');
    render(<Opened parts={[[item('Копия')]]} />);
    document.addEventListener('focusin', onFocus);
    fireEvent.click(screen.getByRole('button', { name: 'Ещё' }));
    document.removeEventListener('focusin', onFocus);
    expect(document.activeElement).toBe(screen.getByRole('menuitem', { name: 'Копия' }));
    expect(unseen).not.toContain('hidden');
  });

  it('starts at the kind the question is of', () => {
    render(<Opened parts={[[item('Один ответ', { chosen: false }), item('Число', { chosen: true })]]} phone />);
    fireEvent.click(screen.getByRole('button', { name: 'Ещё' }));
    expect(screen.getByRole('menuitemradio', { name: 'Число' })).toBe(document.activeElement);
  });

  it('keeps its keys from the page under it', () => {
    const page = vi.fn();
    render(<div onKeyDown={page}><Opened parts={[[item('Копия')]]} /></div>);
    fireEvent.click(screen.getByRole('button', { name: 'Ещё' }));
    press('ArrowDown');
    expect(page).not.toHaveBeenCalled();
  });
});

describe('useSheet', () => {
  it('draws a component only for its own question', () => {
    const data = createFakeSheet(EXAMPLES.chemistry5());
    const drawn: string[] = [];
    const One = ({ id }: { id: string }) => {
      drawn.push(id);
      return <p>{useSheet(data, (state) => state.questions.get(id)!).draft.stem}</p>;
    };
    render(<><One id="q1" /><One id="q2" /></>);
    drawn.length = 0;
    act(() => data.edit('q2', (draft) => typed(draft, 'stem', 'Какие?'), 'stem'));
    expect(drawn).toEqual(['q2']);
    expect(screen.getByText('Какие?')).toBeInTheDocument();
  });
});
