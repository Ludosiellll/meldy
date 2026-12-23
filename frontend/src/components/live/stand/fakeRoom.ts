/** The movement room's socket for the projector's tests: what the screen sent, and the room's messages by hand. */
import { act } from '@testing-library/react';

export class FakeSocket {
  static all: FakeSocket[] = [];
  static get last(): FakeSocket {
    return FakeSocket.all[FakeSocket.all.length - 1];
  }

  readyState = 0;
  binaryType = 'blob';
  sent: string[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onclose: ((ev: { code: number }) => void) | null = null;
  onerror: (() => void) | null = null;

  constructor(public url: string) {
    FakeSocket.all.push(this);
  }

  send(data: string): void {
    this.sent.push(data);
    if (typeof data === 'string' && data.includes('"t":"ping"')) queueMicrotask(() => this.text({ t: 'pong', c: JSON.parse(data).c, tick: 1, ms: 1 }));
  }

  close(): void {
    this.readyState = 3;
  }

  open(): void {
    this.readyState = 1;
    this.onopen?.();
  }

  text(obj: unknown): void {
    this.onmessage?.({ data: JSON.stringify(obj) });
  }

  cmds(): Array<{ t: string; op?: string }> {
    return this.sent.map((d) => JSON.parse(d) as { t: string; op?: string }).filter((m) => m.t === 'cmd');
  }
}

/** The room says this. */
export async function say(msg: unknown): Promise<void> {
  await act(async () => FakeSocket.last.text(msg));
}

/** The host's welcome with these players in the room, entity ids from 1. */
export const welcomeOf = (players: ReadonlyArray<{ player_id: string; name: string; look: unknown }>) => ({
  t: 'welcome', v: 1, role: 'host', tick: 100, ms: 5000, hz: 20, snap: 2, q: 10, speed: 260, r: 18, npc_r: 26,
  map: { w: 1600, h: 900, solids: [], zones: [], spawns: [[800, 520]], npc_spawns: [] },
  roster: players.map((p, i) => [i + 1, 0, p.player_id, p.name, p.look]),
  frozen: false,
});
