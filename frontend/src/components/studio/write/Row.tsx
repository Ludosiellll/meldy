import type { ReactNode } from 'react';
import { uiIcon, type UiName } from '../icons';

/** A small button of a line: a picture, up, down, away. Tab passes it by; → at the end of the line comes to it. */
export function lineTool(name: UiName | ReactNode, label: string, act: () => void, more: { off?: boolean; drop?: number } = {}) {
  return (
    <button type="button" className="kw-tool" aria-label={label} title={label} tabIndex={-1} disabled={more.off} data-drop={more.drop} onClick={act}>
      {typeof name === 'string' ? uiIcon(name as UiName) : name}
    </button>
  );
}

/** «+ Добавить вариант». */
export function addLine(words: string, act: () => void) {
  return <button type="button" className="kw-add" onClick={act}>{uiIcon('plus')}{words}</button>;
}
