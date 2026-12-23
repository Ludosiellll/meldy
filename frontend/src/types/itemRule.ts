/**
 * What the server answers when a question that has people is changed or deleted (migration
 * 20261223120000_constructor_drafts.sql). Kept out of types/container.ts: that file is copied into the bot's plan.
 */
import type { TestItem, Uuid } from './container';

/** The people of a question, each once. The author's own trial attempts are nobody. */
export interface ItemPeople {
  /** Handed in a quiz that had it. */
  shown: number;
  /** Have a saved answer to it and are not writing now. */
  answered: number;
  /** Write a quiz that has it: not handed in, and its time limit still runs or it was begun or answered within the last hour. */
  writing: number;
  /** Learn it day by day. In an answer about a change: only those whose learning of it would start anew. */
  members: number;
}
export type ItemPeopleRow = ItemPeople & { item_id: Uuid };

/** container_items_people: the questions that have anybody, and how many people write any quiz of the test now. */
export interface TestPeople {
  writing: number;
  items: ItemPeopleRow[];
}

/** The author may still do it, with a yes: another right answer, other partial scores, learning that starts anew. */
export type AskAbout = 'key' | 'partial' | 'members';
/** Not while they write, or not any more: the kind, lines added, removed, moved or of another number, no right answer. */
export type ClosedAbout = 'kind' | 'count' | 'added' | 'removed' | 'moved' | 'no_key';

/** A row with the number of its last change: `p_seen` of the next one. */
export type SeenItem = TestItem & { content_rev: number };

export interface ItemChangeSaved {
  status: 'saved';
  id: Uuid;
  rev: number;
  rev_changed: boolean;
  content_rev: number;
  doubts_resolved: number;
  ai_key: boolean;
  points: number;
  /** Only when the page was behind: its own words were there already (a repeated call), other fields may differ. */
  row?: SeenItem;
}
export interface ItemChangeHeld<Status extends 'ask' | 'closed', About> extends ItemPeople {
  status: Status;
  what: About;
  /** People who chose an option that is being removed (closed, removed); else 0. */
  chosen: number;
}
export type ItemChange =
  | ItemChangeSaved
  | ItemChangeHeld<'ask', AskAbout>
  | ItemChangeHeld<'closed', ClosedAbout>
  /** Another tab changed the question since; nothing was written. */
  | { status: 'changed'; row: SeenItem };

export type ItemsDeletion =
  | { status: 'deleted'; ids: Uuid[] }
  /** The questions of the call that have people; nothing was deleted, not even the others. */
  | { status: 'ask' | 'closed'; what: 'delete'; items: ItemPeopleRow[] };

/** An answer quiz_answer and quiz_guest_answer left out: the question is not what it was, or it is gone. */
export interface SkippedAnswer {
  item_id: Uuid;
  why: 'changed' | 'gone';
}
