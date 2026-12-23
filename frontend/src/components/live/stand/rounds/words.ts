/**
 * What each kind of movement round says on the projector and on the phones. Plain Russian, one short sentence per
 * thought. Kept apart from the rounds themselves: the setup page and the phone's card read it without any 3D.
 */
import { ROUND_NAME, nb } from '../../host/copy';
import type { RoundId, RoundWords } from './types';

const counted = (verb: string) => (right: number, of: number) => ({ before: `${verb} `, n: nb(right), after: ` из ${nb(of)}` });
const letter = (option: number, letters: readonly string[]) => letters[option] ?? '?';

const STAND: RoundWords = {
  name: ROUND_NAME.stand,
  board: 'Встаньте на верный ответ. Остальной пол провалится.',
  badge: '',
  first: 'Ведите пальцем, чтобы бежать',
  keys: 'Стрелки или W A S D — бежать',
  here: (option, letters) => (option === null ? 'Бегите к ответу' : `Вы на ${letter(option, letters)}`),
  down: '',
  missed: 'Вы не встали на ответ',
  counted: counted('Устояли'),
  nobody: 'Никто не устоял',
};

export const WORDS: Record<RoundId, RoundWords> = {
  stand: STAND,
  chase: {
    ...STAND,
    name: ROUND_NAME.chase,
    board: 'Убегайте от Дедлайна и встаньте на верный ответ.',
    badge: 'Дедлайн гонится',
    down: 'Дедлайн поймал вас. Бегите обратно',
  },
  track: {
    name: ROUND_NAME.track,
    board: 'Добегите до ворот с верным ответом.',
    badge: ROUND_NAME.track,
    first: 'Бегите к воротам с верным ответом',
    keys: 'Стрелки или W A S D: бегите к воротам',
    here: (option, letters) => (option === null ? 'Бегите к воротам' : `Вы в воротах ${letter(option, letters)}`),
    down: 'Сбило. Бегите дальше',
    missed: 'Вы не добежали до ворот',
    counted: counted('Верно'),
    nobody: 'Никто не ответил верно',
  },
  snow: {
    name: ROUND_NAME.snow,
    board: 'Попадите снежком в вагон с верным ответом.',
    badge: ROUND_NAME.snow,
    first: 'Встаньте напротив вагона и бросьте снежок',
    keys: 'Стрелки: идти. Пробел: бросить',
    here: (option, letters) => (option === null ? 'Бросьте снежок в вагон' : `Ваш ответ ${letter(option, letters)}`),
    down: 'Вас засыпало. Бросьте ещё раз',
    missed: 'Вы остались без ответа',
    counted: counted('Верно'),
    nobody: 'Никто не ответил верно',
  },
};
