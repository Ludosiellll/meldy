/**
 * What goes to the server, and when (konstr/DESIGN.md §8.5, konstr/server.md §2–4). One loop, one request at a time:
 * the changes of questions whose time has come, then new questions, then deletions, then the page with the drafts, then
 * the name in the lists. Each request is worked out from the last answer. One that ended without an answer is sent again
 * exactly as it was before anything else is: every call of the server may be repeated, a changed one may not.
 */
import { isGone, isOffline } from '../../../api/containers';
import { isStale, refusedRule } from '../../../api/testDocs';
import { draftsToStore, DRAFTS_STOP_BYTES, type Work } from '../../../lib/studio/drafts';
import { DEFAULT_TITLE, jsonbTextBytes, ruleMessage, sameValue } from '../../../lib/studio/doc';
import { putBackShape } from '../../../lib/studio/changeRule';
import { anotherOf, nextStage, readiness, rowAfter, rowOf, rowTakes, takeBack, type Stage } from '../../../lib/studio/questionEdits';
import type { ItemChange, ItemPeople } from '../../../types/itemRule';
import { cleanDraft } from '../../../lib/studio/sheetModel';
import { newRef, type SheetDraft } from '../../../types/sheet';
import type { ItemInput } from '../../../types/container';
import { errorText } from '../../containers/copyImport';
import { inputOf } from '../../containers/keys/editorModel';
import { numbered } from '../../test/buildModel';
import { RULE, sheetWords } from '../copySheet';
import { STUDIO } from '../copyStudio';
import { meet, meetRow } from './opening';
import { refreshPeople } from './people';
import { nowhere, originOf, storedText, withOrigin, type Core } from './sheetCore';

const codeOf = (error: unknown): string => String((error as { code?: unknown } | null)?.code ?? '');
/** The server said no to these very words: they are not sent again until they are others. */
const isRefusal = (error: unknown) => ['22023', 'P0002', 'MC007'].includes(codeOf(error));
/** …or to the person (signed out, not theirs). Nothing was written either way, so the call need not be repeated as it was. */
const isAnswer = (error: unknown) => isRefusal(error) || ['28000', '42501', 'MC020'].includes(codeOf(error));
const AGAIN = { offline: 5000, failed: 30_000 } as const;
/** A batch of new questions; the call itself takes 250 at a time. */
const ADD_AT_ONCE = 250;

type Job = () => Promise<void>;

export interface Outbox {
  /** Sends what is due. Resolves when nothing more can go now. */
  run: () => Promise<void>;
  /** After `stale`: the page as the other tab left it, with what is only here. */
  reload: () => Promise<void>;
  stop: () => void;
}

export function createOutbox(core: Core): Outbox {
  const { server, rows, holds, due, unsent, typing, fresh, asked, agreed, agreedGone, refused, page, wire, saved } = core;
  let stuck: Job | null = null;
  let running: Promise<void> | null = null;
  let again: number | undefined;
  let stopped = false;
  let metOver = '';
  /** The last change of a question that was nothing new to the server: not sent to the same row again, whatever it looks like here. */
  const nothing = new Map<string, string>();

  const refuse = (key: string, stamp: string, message: string) => refused.set(key, { stamp, message });

  // ─────────────────────────────────────────────── a finished question

  function judge(id: string): Job | null {
    const draft = core.drafts.get(id);
    const row = rows.get(id);
    // A question that is typed in again is judged when it is left again.
    if (!draft || !row || !core.onPage(id) || typing.has(id) || !unsent.has(id)) return null;
    if (holds.get(id)?.status === 'changed') { core.pageNow(); return null; }
    const hold = holds.get(id);
    const settle = () => {
      if (hold?.status !== 'closed' && !(hold?.status === 'ask' && hold.what === 'delete')) core.drop(id);
      refused.delete(id);
      core.publish([id]);
    };
    const stage = nextStage(row, draft);
    const stamp = stage ? JSON.stringify(stage.patch) : '';
    if (!stage || nothing.get(id) === `${row.item.content_rev} ${stamp}`) {
      unsent.delete(id);
      if (saved.drafts.edits[row.item.id]) core.pageNow();
      settle();
      return null;
    }
    if (!rowTakes(row, draft)) {
      core.pageNow();
      settle();
      return null;
    }
    const yes = agreed.get(id)?.stamp === stamp;
    if (!yes && ((hold?.status === 'ask' && asked.get(id) === stamp) || refused.get(id)?.stamp === stamp)) { core.pageNow(); return null; }
    return change(id, draft, stage, stamp, yes);
  }

  const change = (id: string, draft: SheetDraft, stage: Stage, stamp: string, yes: boolean): Job => {
    const row = rows.get(id)!;
    core.flying.set(id, stage.draft);
    return async () => {
      let answer: ItemChange;
      try {
        answer = await server.change(row.item.id, stage.patch, yes, row.item.content_rev);
      } catch (error) {
        if (!isAnswer(error)) throw error;
        core.flying.delete(id);
        if (isGone(error)) { lostRow(id); return; }
        if (!isRefusal(error)) { due.add(id); throw error; }
        refuse(id, stamp, errorText(error));
        core.pageNow();
        core.publish([id]);
        return;
      }
      core.flying.delete(id);
      core.batch(() => hear(id, draft, stage, stamp, yes, answer));
    };
  };

  function hear(id: string, draft: SheetDraft, stage: Stage, stamp: string, yes: boolean, answer: ItemChange): void {
    const row = rows.get(id)!;
    // An answer is about the question as it was sent: if it was written in since, it will be asked about again.
    const same = core.drafts.get(id) === draft && core.onPage(id) && !typing.has(id);
    const again = () => { if (!typing.has(id)) due.add(id); };
    const meetPeople = ({ shown, answered, writing, members }: ItemPeople) => {
      // `members` of an answer about a change are only those who would start the question again.
      core.people.set(row.item.id, { shown, answered, writing, members: Math.max(members, core.peopleOf(id).members) });
      if (writing && !core.state.writing) void refreshPeople(core);
    };
    switch (answer.status) {
      case 'saved': {
        wire.savedAt = core.clock();
        refused.delete(id);
        if (answer.content_rev === row.item.content_rev) nothing.set(id, `${answer.content_rev} ${stamp}`);
        if (answer.row) meetRow(core, id, answer.row, stage.draft);
        else rows.set(id, rowAfter(row, stage, answer));
        again();
        core.publish([id], yes && stage.patch.kind === undefined && !agreed.get(id)?.what.has('members') ? { said: RULE.recounted } : {});
        return;
      }
      case 'ask': {
        meetPeople(answer);
        const yesTo = agreed.get(id);
        if (yesTo?.draft === draft && yesTo.what.has(answer.what)) agreed.set(id, { ...yesTo, stamp });
        else if (same) {
          const { shown, answered, writing, members } = answer;
          holds.set(id, { status: 'ask', what: answer.what, shown, answered, writing, members });
          asked.set(id, stamp);
        }
        again();
        core.publish([id]);
        return;
      }
      case 'closed': {
        meetPeople(answer);
        if (same) {
          const { shown, answered, writing, members, chosen } = answer;
          core.drop(id);
          core.setDraft(id, anotherOf(draft, takeBack(draft, stage.draft, row.draft), putBackShape(draft, row.draft), row.draft));
          // «no_key» is not asked for from here: a question without its answer stays in the drafts.
          if (answer.what !== 'no_key') holds.set(id, { status: 'closed', what: answer.what, chosen, shown, answered, writing, members });
        }
        again();
        core.publish([id]);
        return;
      }
      case 'changed':
        // Not under a hand that is writing: the next call hears the same.
        if (typing.has(id)) return;
        meetRow(core, id, answer.row, row.draft);
        again();
        core.publish([id]);
    }
  }

  /** The question was deleted elsewhere while it was written in here: its words stay, as a new question. */
  function lostRow(id: string): void {
    const { item } = rows.get(id)!;
    core.origins.set(id, originOf(item, item.subject_id));
    rows.delete(id);
    unsent.delete(id);
    core.drop(id);
    core.pageNow();
    core.publish([id]);
  }

  // ─────────────────────────────────────────────── new questions

  function newcomers(): Job | null {
    const { blocks } = core.state.doc;
    let subject = core.meta.subjectId;
    let of: string | null = null;
    const batch: Array<{ id: string; draft: SheetDraft; input: ItemInput }> = [];
    for (const block of blocks) {
      if (block.type !== 'question') continue;
      const row = rows.get(block.id);
      if (row) { subject = row.item.subject_id; continue; }
      const draft = core.drafts.get(block.id);
      if (!draft || fresh.has(block.id) || typing.has(block.id) || holds.has(block.id) || !readiness(draft)) continue;
      const origin = core.origins.get(block.id);
      const own = origin?.subjectId ?? subject;
      if (of !== null && own !== of) continue;
      const input = withOrigin({ ...inputOf(cleanDraft(draft), '', newRef(block.id)), points: block.points }, origin);
      if (refused.get(block.id)?.stamp === JSON.stringify(input)) continue;
      of = own;
      batch.push({ id: block.id, draft, input });
      if (batch.length === ADD_AT_ONCE) break;
    }
    return batch.length && of ? add(of, batch) : null;
  }

  const add = (subjectId: string, batch: Array<{ id: string; draft: SheetDraft; input: ItemInput }>): Job => {
    const inputs = numbered(batch.map((entry) => entry.input), [...rows.values()].map((row) => row.item), subjectId);
    for (const { id, draft } of batch) core.flying.set(id, cleanDraft(draft));
    const landed = () => { for (const { id } of batch) core.flying.delete(id); };
    return async () => {
      let made: Awaited<ReturnType<typeof server.add>>;
      let read: Awaited<ReturnType<typeof server.rows>>;
      try {
        made = await server.add(subjectId, inputs);
        // The same ref twice makes one row and does not change its words, so the row is read, not guessed.
        read = await server.rows(made.map((entry) => entry.id));
      } catch (error) {
        if (!isAnswer(error)) throw error;
        landed();
        if (!isRefusal(error)) throw error;
        refuseAdded(batch, error);
        return;
      }
      landed();
      const items = new Map(read.map((item) => [item.id, item]));
      const ids = new Map(made.map((entry) => [entry.ref, entry.id]));
      for (const { id, draft } of batch) {
        const item = items.get(ids.get(newRef(id)) ?? '');
        if (!item) continue;
        rows.set(id, rowOf(item, cleanDraft(draft)));
        refused.delete(id);
        core.origins.delete(id);
        fresh.delete(id);
        unsent.add(id);
        if (!typing.has(id)) due.add(id);
      }
      wire.savedAt = core.clock();
      core.pageNow();
      core.publish(batch.map((entry) => entry.id));
    };
  };

  function refuseAdded(batch: Array<{ id: string; draft: SheetDraft; input: ItemInput }>, error: unknown): void {
    const rule = /^item (\d+): (.+)$/.exec(refusedRule(error) ?? '');
    const one = rule ? batch[Number(rule[1]) - 1] : undefined;
    if (one && rule![2].endsWith('material_ids')) {
      // The lecture was deleted since: the question comes without it rather than not at all, and the author is told.
      core.setDraft(one.id, { ...one.draft, materialIds: [] });
      core.publish([one.id], { toast: core.toast(STUDIO.lecturesDropped, false) });
      return;
    }
    for (const { id, input } of one ? [one] : batch) refuse(id, JSON.stringify(input), errorText(error));
    core.pageNow();
    core.publish();
  }

  // ─────────────────────────────────────────────── deletions

  function removals(): Job | null {
    if (rows.size === 0) return null;
    const off = [...rows.keys()].filter((id) => !core.onPage(id));
    const sure = off.filter((id) => agreedGone.has(id));
    const ids = sure.length ? sure : off;
    return ids.length ? remove(ids, sure.length > 0) : null;
  }
  const remove = (ids: string[], yes: boolean): Job => {
    const byRow = new Map(ids.map((id) => [rows.get(id)!.item.id, id]));
    for (const id of ids) core.leaving.add(id);
    return async () => {
      const answer = await server.remove([...byRow.keys()], yes);
      core.leaving.clear();
      core.batch(() => {
        if (answer.status === 'deleted') {
          for (const [rowId, id] of byRow) {
            const { item } = rows.get(id)!;
            core.origins.set(id, originOf(item, item.subject_id));
            rows.delete(id);
            unsent.delete(id);
            core.people.delete(rowId);
            core.percents.delete(rowId);
            agreedGone.delete(id);
          }
          wire.savedAt = core.clock();
          core.pageNow();
          core.publish(ids);
          return;
        }
        // People have met some of them since the page last asked: those come back to their places with the question.
        let { doc } = core.state;
        const back: string[] = [];
        for (const { item_id, shown, answered, writing, members } of answer.items) {
          const id = byRow.get(item_id);
          if (!id) continue;
          const who = { shown, answered, writing, members };
          core.people.set(item_id, who);
          agreedGone.delete(id);
          holds.set(id, writing ? { status: 'closed', what: 'delete', chosen: 0, ...who } : { status: 'ask', what: 'delete', ...who });
          doc = core.putBackBlock(doc, id);
          back.push(id);
        }
        // An answer about nobody we know: said as a failure, and asked again later.
        if (!back.length) throw new Error('');
        core.publish(back, { doc, toast: null });
      });
    };
  };

  // ─────────────────────────────────────────────── the page and the drafts

  function pageJob(): Job | null {
    // Nothing is written yet in a test that is not made: there is nothing to make it for.
    if (nowhere(core)) return null;
    const work = core.work();
    const drafts = storedText(work.drafts);
    const others = { doc: !sameValue(work.doc, saved.doc), drafts: drafts !== storedText(saved.drafts) };
    if (!others.doc && !others.drafts) {
      refused.delete('page');
      return null;
    }
    // The first save makes the page and lays the drafts beside it; later each goes when it is another.
    const [docGoes, draftsGo] = saved.rev === 0 ? [true, true] : [others.doc, others.drafts];
    const stamp = JSON.stringify(work.doc) + drafts;
    if (refused.get('page')?.stamp === stamp) return null;
    if (draftsGo && jsonbTextBytes(work.drafts) > DRAFTS_STOP_BYTES) {
      refuse('page', stamp, sheetWords(core.meta.exam).full.drafts);
      return null;
    }
    const view = core.state.doc;
    const words = new Map(work.drafts.parts.flatMap(({ id, block }) => (block.type === 'question' ? [[id, block.draft] as const] : [])));
    const sent: Work = { doc: docGoes ? work.doc : saved.doc, drafts: draftsGo ? work.drafts : saved.drafts };
    page.sent = sent;
    return async () => {
      try {
        const answer = await server.save(docGoes ? work.doc : null, saved.rev, draftsGo ? draftsToStore(work.drafts) : null);
        Object.assign(saved, { rev: answer.rev, ...sent, view, words });
        wire.savedAt = core.clock();
        refused.delete('page');
      } catch (error) {
        const rule = refusedRule(error);
        // Another tab deleted a question and has not saved its page yet: the same meeting, only earlier.
        const lost = rule !== null && /:item_id$/.test(rule) && metOver !== stamp;
        if (isStale(error) || lost) {
          await meet(core, { ...sent, view, words });
          metOver = lost ? stamp : '';
        } else if (isRefusal(error)) refuse('page', stamp, rule ? ruleMessage(rule, work.doc) : errorText(error));
        else throw error;
      }
      page.sent = null;
      core.publish();
    };
  }
  function nameJob(): Job | null {
    const wanted = core.state.doc.title.trim() || DEFAULT_TITLE;
    if (!wire.follows || wanted === wire.listTitle) return null;
    return async () => {
      await server.rename(wanted);
      wire.listTitle = wanted;
      wire.savedAt = core.clock();
      core.publish();
    };
  }

  // ─────────────────────────────────────────────── the loop

  function next(): Job | null {
    for (const id of due) {
      due.delete(id);
      const job = judge(id);
      if (job) return job;
    }
    const made = newcomers();
    if (made) return made;
    if (!page.due) return null;
    const job = removals() ?? pageJob() ?? nameJob();
    if (!job) Object.assign(page, { due: false, dirty: false });
    return job;
  }

  async function loop(): Promise<void> {
    window.clearTimeout(again);
    wire.busy = true;
    try {
      while (!stopped && !wire.stale) {
        const job: Job | null = stuck ?? next();
        if (!job) break;
        stuck = job;
        core.retell();
        await job();
        stuck = null;
        wire.offline = false;
        wire.failed = null;
        core.retell();
      }
      wire.offline = false;
      wire.failed = null;
    } catch (error) {
      if (isAnswer(error)) stuck = null;
      wire.offline = isOffline(error);
      wire.failed = wire.offline ? null : errorText(error);
      if (!stopped) again = window.setTimeout(run, wire.offline ? AGAIN.offline : AGAIN.failed);
    }
    wire.busy = false;
    running = null;
    core.keep();
    core.retell();
  }
  function run(): Promise<void> {
    if (running) return running;
    const now = loop();
    // Nothing to send: it is over already.
    if (wire.busy) running = now;
    return now;
  }
  return {
    run,
    reload: () => {
      if (wire.stale) {
        wire.stale = false;
        stuck = () => meet(core, saved, true);
      }
      return run();
    },
    stop: () => { stopped = true; window.clearTimeout(again); },
  };
}
