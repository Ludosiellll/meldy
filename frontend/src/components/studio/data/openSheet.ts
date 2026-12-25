/** A test opened for the constructor: its state, the sending, the acts, and the clock of the page around them. */
import { onLastMoment } from '../../../lib/draftRescue';
import type { SheetData } from '../../../types/sheet';
import { createActs } from './acts';
import { createOutbox } from './outbox';
import { openCore, type OpenOptions } from './opening';
import { readPercents, refreshPeople } from './people';

/** While somebody writes the test, how many is read again (konstr/server.md §3). */
const PEOPLE_AGAIN = 60_000;

export interface OpenSheet {
  data: SheetData;
  /** The page is left: what is not sent goes now, and stays in the browser if it cannot. Resolves when that is known. */
  close: () => Promise<void>;
}

export async function openSheet(options: OpenOptions): Promise<OpenSheet> {
  const core = await openCore(options);
  const { make } = core.meta;
  // From the moment it is made a new test is known by its own id.
  if (make) core.meta.make = async () => { const testId = await make(); if (core.state.testId !== testId) core.publish([], { testId }); return testId; };
  const outbox = createOutbox(core);
  core.wake = () => { void outbox.run(); };
  const data = createActs(core, outbox);
  const forget = onLastMoment(core.keep);
  const again = window.setInterval(() => { if (core.state.writing > 0) void refreshPeople(core); }, PEOPLE_AGAIN);
  window.addEventListener('online', core.wake);
  void refreshPeople(core);
  void readPercents(core);
  core.wake();
  return {
    data,
    close: () => {
      window.clearInterval(again);
      window.removeEventListener('online', core.wake);
      core.heard.clear();
      return data.save().then(() => {
        core.keep();
        outbox.stop();
        core.stopPause();
        forget();
        core.copies?.close();
      });
    },
  };
}
