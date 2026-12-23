import type { KeyboardEvent } from 'react';

const STOPS = 'button:not([tabindex="-1"]):not(:disabled), a[href], input:not(:disabled), textarea, select, iframe, [tabindex="0"]';

/** The Tab key goes round inside a dialog: what lies under it is out of reach. */
export function keepTab(event: KeyboardEvent<HTMLElement>): void {
  if (event.key !== 'Tab') return;
  const stops = [...event.currentTarget.querySelectorAll<HTMLElement>(STOPS)];
  const now = stops.indexOf(document.activeElement as HTMLElement);
  const edge = event.shiftKey ? 0 : stops.length - 1;
  // Not on a stop (the name of the dialog has the focus): only a step back would leave it.
  if (stops.length === 0 || (now !== edge && !(now < 0 && event.shiftKey))) return;
  event.preventDefault();
  stops[event.shiftKey ? stops.length - 1 : 0].focus();
}
