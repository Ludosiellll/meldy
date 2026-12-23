import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { DocBlock, QuestionBlock } from '../../../types/testDoc';
import { sheetPages } from '../../../lib/studio/sheetModel';
import { topOf } from './acts';
import { PART_WORDS } from '../copySheet';
import { uiIcon } from '../icons';
import { useSheet } from '../kit/useSheet';
import { createWatch, firstSeen, guessHeight, heightsOf, keepPlace, type Watch } from './near';
import { PagePart } from './PagePart';
import { PageQuestion } from './PageQuestion';
import { useRoom } from './room';
import { Signs } from './Signs';

/** The neighbours of the open question are drawn with it: the first look after a jump finds them there. */
const BESIDE = 4;
/** The room between two blocks, a part of the height of the page (write.css .kw-gap). */
const GAP = { wide: 10, phone: 6 };

/** The questions and the other parts of the page that is shown. */
export function Blocks() {
  const { data, place, size } = useRoom();
  const blocks = useSheet(data, (state) => state.doc.blocks);
  const numbers = useSheet(data, (state) => state.numbers);
  const top = useSheet(data, (state) => topOf(state.doc));
  const open = useSheet(place, (state) => state.open);
  const page = useSheet(place, (state) => state.page);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- the sheet scrolls in another box on a phone: watched anew
  const watch = useMemo(() => createWatch(), [size.phone]);

  const { paged, ranges } = sheetPages({ blocks });
  const { start, end } = ranges[page] ?? ranges[ranges.length - 1];
  // The head of the sheet shows its own cover and the name of the page itself.
  const shown = blocks.slice(Math.max(start, top), end).filter((block, at) => !(paged && start > 0 && at === 0 && block.type === 'page'));
  const openAt = shown.findIndex((block) => block.id === open);
  const heightOf = (block: DocBlock) => heightsOf(place).get(block.id) ?? guessHeight(block, data.get().questions.get(block.id), size.phone);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- only for the first look at a page
  const early = useMemo(() => firstSeen(shown.map((block) => [block.id, heightOf(block) + (size.phone ? GAP.phone : GAP.wide)] as const), place.get().scroll), [page, size.phone]);
  return (
    <div className="kw-blocks">
      {shown.map((block, at) => (
        <Slot
          key={block.id} id={block.id} part={block.type === 'question' ? null : block} n={numbers.get(block.id) ?? 0}
          open={block.id === open} beside={openAt >= 0 && Math.abs(at - openAt) <= BESIDE} early={early.has(block.id)}
          first={block === blocks[top]} last={block === blocks[blocks.length - 1]} height={heightOf(block)} watch={watch}
        />
      ))}
    </div>
  );
}

interface SlotProps {
  id: string;
  /** Null: a question, which hears its own words itself. */
  part: Exclude<DocBlock, QuestionBlock> | null;
  n: number;
  open: boolean;
  beside: boolean;
  early: boolean;
  first: boolean;
  last: boolean;
  /** While it is only a box; its own height, once it has been seen, goes first. */
  height: number;
  watch: Watch;
}
/** The place of one block: its words when it is near, and before it the room where something may be put in. */
const Slot = memo(function Slot({ id, part, n, open, beside, early, first, last, height, watch }: SlotProps) {
  const { place, menu, acts, size, words } = useRoom();
  const node = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(early || !watch.works);
  useEffect(() => watch.on(node.current!, (isNear, now) => {
    if (!isNear) heightsOf(place).set(id, now);
    setNear(isNear);
  }), [watch, place, id]);
  const drawn = near || open || beside;
  const was = useRef(drawn);
  useLayoutEffect(() => {
    if (drawn && !was.current) keepPlace(node.current!, height);
    was.current = drawn;
  });
  return (
    <>
      <div className="kw-gap">
        {drawn && !size.phone ? (
          <button type="button" className="kw-gap-b" tabIndex={-1} onClick={(event) => menu({ kind: 'add', index: acts.indexOf(id), anchor: event.currentTarget })}>{uiIcon('plus')}{words.add.here}</button>
        ) : null}
      </div>
      <div
        ref={node} className="kw-blk" data-id={id} data-open={open ? '' : undefined} role="group" tabIndex={-1} aria-label={part ? PART_WORDS[part.type] : words.question.no(n)}
        style={drawn ? undefined : { height: heightsOf(place).get(id) ?? height }}
      >
        {!drawn ? null : part ? <PagePart block={part} open={open} first={first} last={last} /> : <PageQuestion id={id} n={n} open={open} first={first} last={last} />}
        {open ? <Signs /> : null}
      </div>
    </>
  );
});
