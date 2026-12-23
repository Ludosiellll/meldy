/**
 * Long work in slices: a page that loads the characters must still answer a tap. `take` gives the browser its turn once
 * the slice has run its time, and costs nothing before that.
 */

/** Longest stretch of work between two turns of the browser, ms (a slow phone does a quarter of the work in it). */
const SLICE_MS = 10;

export class Breath {
  private since = performance.now();

  async take(): Promise<void> {
    if (performance.now() - this.since < SLICE_MS) return;
    await turn();
    this.since = performance.now();
  }
}

/** The end of the queue of tasks. A message, not a timer: a hidden tab holds timers back for a second each. */
function turn(): Promise<void> {
  return new Promise((done) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      port1.close();
      done();
    };
    port2.postMessage(null);
  });
}
