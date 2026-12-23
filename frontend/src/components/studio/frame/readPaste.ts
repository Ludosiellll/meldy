/**
 * «Вставить готовые вопросы» without a screen: a text read by the server (POST /api/tests/paste, as the quick test
 * reads it) and put on the sheet. The dialog and a paste right into the sheet do the same thing, so it is said here.
 */
import { parsePaste } from '../../../api/containers';
import type { BankParseResult } from '../../../types/container';
import type { PasteRead, Place, SheetData } from '../../../types/sheet';
import { newImportId } from '../../containers/import/importModel';
import { quickInputs, quickQuestions } from '../../quick/quickModel';
import { sheetWords } from '../copySheet';

/** What the server read in a text or a file, as questions of a sheet. */
export function pasteOf(result: BankParseResult): PasteRead {
  const list = quickQuestions(result);
  const importId = newImportId();
  const made = list.flatMap((question, at) => {
    const ref = `${importId}:${at + 1}`;
    const [input] = quickInputs([question], importId);
    if (input) return [{ ...input, ref }];
    // A question with neither options nor an answer is a question all the same: its answer is written on the sheet.
    return question.stem && !question.options.length ? [{ ref, stem: question.stem, options: [], correct: [], answers: [], kind: 'short' as const }] : [];
  });
  return { made, bare: made.filter((input) => !input.correct.length && !input.answers?.length).length, skipped: result.skipped };
}
/** Throws when there is no network: the text stays where it was written. */
export const readPaste = async (text: string, parse: (text: string) => Promise<BankParseResult> = parsePaste): Promise<PasteRead> => pasteOf(await parse(text));

/** The questions on the sheet, the words about them, and the person at the first one that needs an answer. */
export function putPasted(data: SheetData, place: Place, read: PasteRead, index = data.get().doc.blocks.length, instead: string | null = null): boolean {
  const added = data.addReady(read.made, index, instead);
  if (!added) return false;
  data.tell(sheetWords(data.get().exam).toast.added(added.ids.length, added.bare.length, read.skipped), { back: true });
  place.goTo(added.bare[0] ?? added.ids[0]);
  return true;
}
