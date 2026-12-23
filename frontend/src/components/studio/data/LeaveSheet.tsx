import type { ComponentProps } from 'react';
import { nb } from '../../containers/copyImport';
import { Sheet } from '../../containers/ui';
import type LeavePrompt from '../LeavePrompt';
import '../kit/kit.css';

/** The question of LeavePrompt in the dialog and the buttons of the new constructor; leave.ts useSheetLeave gives its words. */
export default function LeaveSheet({ title, text, problem, busy, saveLabel, discardLabel, stayLabel, onSave, onDiscard, onStay }: ComponentProps<typeof LeavePrompt>) {
  return (
    <Sheet
      title={nb(title)}
      bare
      onClose={() => { if (!busy) onStay(); }}
      actions={
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {saveLabel ? <button type="button" className="sh-blue" data-autofocus="" disabled={busy} aria-busy={busy || undefined} onClick={onSave}>{saveLabel}</button> : null}
          <button type="button" className="sh-line" data-autofocus={saveLabel ? undefined : ''} disabled={busy} onClick={onStay}>{stayLabel}</button>
          <button type="button" className="sh-words" disabled={busy} onClick={onDiscard}>{discardLabel}</button>
        </div>
      }
    >
      {text ? <p>{nb(text)}</p> : null}
      {problem ? <p role="alert">{nb(problem)}</p> : null}
    </Sheet>
  );
}
