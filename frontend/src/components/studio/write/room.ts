/**
 * What every part of the sheet needs, given once: the data, the place, the pictures, the words of a test or an exam. The
 * object stays the same while one writes, so taking it redraws nothing.
 */
import { createContext, useContext } from 'react';
import type { Place, SheetData, SheetPictures, SheetSize, SheetTools } from '../../../types/sheet';
import type { SheetWords } from '../copySheet';
import type { Acts } from './acts';

/** The menus of the sheet: of a question, of its kind, of what to add at `index` of the blocks. */
export type MenuAsk =
  | { kind: 'question' | 'kind'; id: string; anchor: HTMLElement }
  /** `instead`: an empty text that «/» was typed in gives its place. */
  | { kind: 'add'; index: number; only?: 'question' | 'part'; instead?: string; anchor: HTMLElement };

export interface Room {
  data: SheetData;
  place: Place;
  tools: SheetTools;
  pictures: SheetPictures;
  size: SheetSize;
  exam: boolean;
  words: SheetWords;
  acts: Acts;
  menu: (ask: MenuAsk) => void;
}

export const RoomContext = createContext<Room | null>(null);
export const useRoom = (): Room => useContext(RoomContext)!;
