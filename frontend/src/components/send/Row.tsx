import type { ReactNode } from 'react';
import { isoFromLocal, localInput } from '../quiz/setupModel';
import { chevron } from '../studio/write/QuestionFoot';

/** `value` of what cannot be a select's own words: no limit, no mark. */
type Value = string | number | null;
export interface Choice<T extends Value> {
  value: T;
  words: string;
}
interface RowProps<T extends Value> {
  id: string;
  label: string;
  value: T;
  choices: readonly Choice<T>[];
  onChange: (value: T) => void;
  /** The server does not let it be another any more. */
  locked?: boolean;
  disabled?: boolean;
  /** Ids of the lines under the row that speak of it. */
  said?: string;
}

/** One setting: its name at the left, how it is at the right. A real select lies over the row, so a phone opens its own list. */
export function Row<T extends Value>({ id, label, value, choices, onChange, locked = false, disabled = false, said }: RowProps<T>) {
  const at = Math.max(0, choices.findIndex((choice) => choice.value === value));
  return (
    <label className="sn-row" data-locked={locked || undefined}>
      <span className="sn-row-l">{label}</span>
      <span className="sn-row-v">
        <span aria-hidden="true">{choices[at]?.words}</span>{locked ? null : chevron}
        <select data-set={id} aria-label={label} aria-describedby={said} disabled={locked || disabled} value={at} onChange={(event) => onChange(choices[Number(event.target.value)].value)}>
          {choices.map((choice, index) => <option key={index} value={index}>{choice.words}</option>)}
        </select>
      </span>
    </label>
  );
}

export function DateRow({ id, label, value, disabled, onChange }: { id: string; label: string; value: string | null; disabled: boolean; onChange: (value: string | null) => void }) {
  return (
    <label className="sn-row">
      <span className="sn-row-l">{label}</span>
      <input className="sn-field" type="datetime-local" data-set={id} aria-label={label} value={localInput(value)} disabled={disabled} onChange={(event) => onChange(isoFromLocal(event.target.value))} />
    </label>
  );
}
export const Note = ({ id, bad, children }: { id?: string; bad?: boolean; children: ReactNode }) => <p id={id} className="sn-note" data-bad={bad || undefined}>{children}</p>;
