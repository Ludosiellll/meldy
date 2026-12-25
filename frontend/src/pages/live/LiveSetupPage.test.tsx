/**
 * «Провести игру» (/live/new): the picker «Мини-игра с движением» (none, every 3/5/10, «Все вопросы» = «Встань на ответ»
 * with its boss and 15/20/30 s; the battle's mini-games with the arena's boss); «Открыть комнату» in a
 * footer that stays in view; the skipped questions folded with plain reasons; «Назвать в чате трёх лучших» only with
 * a chat bound to the exam.
 */
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setLiveApi } from '../../lib/live/api';
import { createFakeServer } from '../../lib/live/fake';

const groups = vi.hoisted(() => ({ list: [] as Array<{ chatId: number; title: string | null }> }));
vi.mock('../../api/telegramGroups', () => ({
  fetchTelegramGroups: vi.fn(async () => ({ telegramLinked: true, linkActive: true, bot: 'Meldyteach_bot', hours: [], defaultHour: 12, groups: groups.list })),
}));
const auth = vi.hoisted(() => ({ user: { id: 'u1' } as { id: string } | null, loading: false, requestSession: () => {} }));
vi.mock('../../hooks/useAuth', () => ({ useAuth: () => auth }));
// «Какая» ships switched off (types.ts ROUND_KIND_PICK): the tests of it turn it on
const flags = vi.hoisted(() => ({ kindPick: false }));
vi.mock('../../lib/live/types', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/live/types')>()),
  get ROUND_KIND_PICK() {
    return flags.kindPick;
  },
}));
type Q = { id: string; text: string; skip: 'short' | 'options' | 'picture' | null; wideSkip: 'short' | 'options' | null };
const PLAIN: Q[] = [
  ...['Какая команда отменяет транзакцию?', 'Что гарантирует буква I в ACID?', 'Какая команда относится к DDL?', 'Какой оператор объединяет строки?'].map(
    (text, i) => ({ id: `q${i}`, text, skip: null, wideSkip: null }),
  ),
  { id: 'n', text: 'Сколько байт в килобайте?', skip: 'short', wideSkip: 'short' },
];
// a real exam's test: five options a question, some with a picture; two of four options
const REAL: Q[] = [
  ...Array.from({ length: 6 }, (_, i) => ({ id: `r${i}`, text: `Вопрос с пятью вариантами ${i + 1}`, skip: 'options' as const, wideSkip: null })),
  { id: 'p', text: 'Какая связь показана на схеме?', skip: 'picture', wideSkip: null },
  { id: 'f1', text: 'Четыре варианта 1', skip: null, wideSkip: null },
  { id: 'f2', text: 'Четыре варианта 2', skip: null, wideSkip: null },
  { id: 's', text: 'Семь вариантов', skip: 'options', wideSkip: 'options' },
];
const bank = vi.hoisted(() => ({ questions: null as unknown as Array<{ id: string; text: string; skip: unknown; wideSkip: unknown; playSkip?: unknown; standSkip?: unknown }> }));
vi.mock('../../components/live/host/source', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../components/live/host/source')>();
  return {
    ...real,
    loadSource: vi.fn(async (containerId: string) => ({ containerId, title: 'Базы данных', subjectIds: ['s1'], questions: bank.questions })),
  };
});

import { fetchTelegramGroups } from '../../api/telegramGroups';
import LiveSetupPage, { timeOf } from './LiveSetupPage';

async function open(path: string) {
  const view = render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/live/new" element={<LiveSetupPage />} />
        <Route path="/live/:id" element={<p>Игра открыта</p>} />
        <Route path="/login" element={<p>Вход</p>} />
      </Routes>
    </MemoryRouter>,
  );
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
  return view;
}

let server: ReturnType<typeof createFakeServer>;
beforeEach(() => {
  bank.questions = PLAIN;
  groups.list = [];
  server = createFakeServer({ bots: 0, latencyMs: 0, demoPin: null });
  setLiveApi(server);
});
afterEach(() => {
  cleanup();
  setLiveApi(null);
  auth.user = { id: 'u1' };
  flags.kindPick = false;
  vi.mocked(fetchTelegramGroups).mockClear();
});

describe('«Провести игру»', () => {
  it('one picker «Мини-игра с движением», every 5th question first; «Открыть комнату» in the footer that stays in view', async () => {
    const view = await open('/live/new?c=c1');
    expect(screen.getByRole('heading', { level: 1, name: 'Игра по тесту «Базы данных»' })).toBeInTheDocument();
    const mini = screen.getByRole('radiogroup', { name: 'Мини-игра с движением' });
    const radios = within(mini).getAllByRole('radio');
    expect(radios.map((r) => r.textContent)).toEqual(['Нет', 'Каждые 3 вопроса', 'Каждые 5 вопросов', 'Каждые 10 вопросов', 'Все вопросы']);
    expect(within(mini).getByRole('radio', { name: 'Каждые 5 вопросов' })).toHaveAttribute('aria-checked', 'true');
    // the battle, told with its mini-game: four questions in the game, shorter than 5, so the last one is it
    expect(screen.getByRole('heading', { level: 2, name: 'Битва с монстром' })).toBeInTheDocument();
    expect(view.container.querySelector('.lvs-game')?.textContent).toMatch(/На вопросе 4 ученики бегут на верный ответ\./);
    // the battle's times; the boss of the arena
    expect(screen.getByRole('radiogroup', { name: 'Босс' })).toBeInTheDocument();
    const time = screen.getByRole('radiogroup', { name: 'Время на вопрос' });
    expect(within(time).getAllByRole('radio').map((r) => r.textContent?.replace(/\s/g, ' '))).toEqual(['10 с', '20 с', '30 с']);
    expect(within(time).getByRole('radio', { name: /^20\sс$/ })).toHaveAttribute('aria-checked', 'true');
    const button = screen.getByRole('button', { name: 'Открыть комнату' });
    expect(button.closest('.lvs-foot')).not.toBeNull();
    expect(view.container.querySelector('.lvs-foot')?.textContent).toMatch(/Гости увидят верный ответ/);
  });

  it('every 3rd question: the battle with stand_every 3 and the arena\'s boss; the line names the questions', async () => {
    const create = vi.spyOn(server, 'create');
    const view = await open('/live/new?c=c1');
    fireEvent.click(within(screen.getByRole('radiogroup', { name: 'Мини-игра с движением' })).getByRole('radio', { name: 'Каждые 3 вопроса' }));
    expect(view.container.querySelector('.lvs-game')?.textContent).toMatch(/На вопросе 3 ученики бегут на верный ответ\./);
    fireEvent.click(within(screen.getByRole('radiogroup', { name: 'Босс' })).getByRole('radio', { name: 'Скелет' }));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Открыть комнату' }));
      await Promise.resolve();
    });
    expect(create.mock.calls[0][1]).toMatchObject({ mode: 'boss', stand_every: 3, boss: 'skeleton', time_s: 20 });
  });

  it('«Все вопросы» is «Встань на ответ»: the boss with its picture, 15/20/30 s with 15 chosen; made with mode and boss', async () => {
    const create = vi.spyOn(server, 'create');
    await open('/live/new?c=c1');
    fireEvent.click(within(screen.getByRole('radiogroup', { name: 'Мини-игра с движением' })).getByRole('radio', { name: 'Все вопросы' }));
    expect(screen.getByRole('heading', { level: 2, name: 'Встань на ответ' })).toBeInTheDocument();
    const boss = screen.getByRole('radiogroup', { name: 'Босс' });
    expect(within(boss).getAllByRole('radio').map((r) => r.textContent)).toEqual(['Будильник', 'Скелет']);
    expect(within(boss).getByRole('radio', { name: 'Будильник' })).toHaveAttribute('aria-checked', 'true');
    expect(boss.querySelectorAll('img')).toHaveLength(2);
    const time = screen.getByRole('radiogroup', { name: 'Время на вопрос' });
    expect(within(time).getAllByRole('radio').map((r) => r.textContent?.replace(/\s/g, ' '))).toEqual(['15 с', '20 с', '30 с']);
    expect(within(time).getByRole('radio', { name: /^15\sс$/ })).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(within(boss).getByRole('radio', { name: 'Скелет' }));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Открыть комнату' }));
      await Promise.resolve();
    });
    expect(create).toHaveBeenCalledTimes(1);
    expect(create.mock.calls[0][1]).toMatchObject({ mode: 'stand', boss: 'skeleton', time_s: 15, stand_every: 0 });
  });

  it('«Ещё раз» opens the setup with the game played: a stand game «Все вопросы», a battle its own mini-games', async () => {
    await open('/live/new?c=c1&mode=stand');
    expect(within(screen.getByRole('radiogroup', { name: 'Мини-игра с движением' })).getByRole('radio', { name: 'Все вопросы' })).toHaveAttribute('aria-checked', 'true');
    expect(within(screen.getByRole('radiogroup', { name: 'Время на вопрос' })).getByRole('radio', { name: /^15\sс$/ })).toHaveAttribute('aria-checked', 'true');
    cleanup();
    await open('/live/new?c=c1&mini=10');
    expect(within(screen.getByRole('radiogroup', { name: 'Мини-игра с движением' })).getByRole('radio', { name: 'Каждые 10 вопросов' })).toHaveAttribute('aria-checked', 'true');
    cleanup();
    await open('/live/new?c=c1&mini=none');
    expect(within(screen.getByRole('radiogroup', { name: 'Мини-игра с движением' })).getByRole('radio', { name: 'Нет' })).toHaveAttribute('aria-checked', 'true');
  });

  it('the picture is a frame of the game picked, with the boss picked', async () => {
    const view = await open('/live/new?c=c1');
    const shown = () => [...view.container.querySelectorAll('.lvs-scene img')].map((i) => i.getAttribute('src')?.match(/([a-z]+-[a-z]+)\.webp/)?.[1]);
    expect(shown()).toEqual(['battle-clock']);
    fireEvent.click(screen.getByRole('radio', { name: 'Скелет' }));
    expect(shown()).toEqual(['battle-skeleton']);
    fireEvent.click(screen.getByRole('radio', { name: 'Все вопросы' }));
    expect(shown()).toEqual(['stand-skeleton']);
    cleanup();
    flags.kindPick = true;
    const picked = await open('/live/new?c=c1&mode=stand&kind=snow');
    expect(picked.container.querySelector('.lvs-scene img')?.getAttribute('src')).toMatch(/snow-clock/);
    cleanup();
    const mix = await open('/live/new?c=c1&mode=stand');
    expect(mix.container.querySelectorAll('.lvs-scene img')).toHaveLength(4);
  });

  it('«Нет» after «Все вопросы»: the battle\'s own times again, no boss, no mini-game', async () => {
    const create = vi.spyOn(server, 'create');
    await open('/live/new?c=c1');
    const mini = screen.getByRole('radiogroup', { name: 'Мини-игра с движением' });
    fireEvent.click(within(mini).getByRole('radio', { name: 'Все вопросы' }));
    fireEvent.click(within(mini).getByRole('radio', { name: 'Нет' }));
    expect(screen.queryByRole('radiogroup', { name: 'Босс' })).toBeNull();
    expect(screen.getByRole('heading', { level: 2, name: 'Битва с монстром' })).toBeInTheDocument();
    const time = screen.getByRole('radiogroup', { name: 'Время на вопрос' });
    expect(within(time).getByRole('radio', { name: /^20\sс$/ })).toHaveAttribute('aria-checked', 'true');
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Открыть комнату' }));
      await Promise.resolve();
    });
    expect(create.mock.calls[0][1]).toMatchObject({ mode: 'boss', time_s: 20, stand_every: 0 });
    expect(create.mock.calls[0][1]).not.toHaveProperty('boss');
  });

  it('a skipped numeric or text answer says «Ответ вводят сами.»; the list is folded', async () => {
    const view = await open('/live/new?c=c1');
    const folded = view.container.querySelector('details.lvs-skipped')!;
    expect(folded).not.toHaveAttribute('open');
    expect(folded.querySelector('summary')?.textContent).toMatch(/1\s+вопрос не войдёт в игру/);
    expect(folded.textContent).toMatch(/Сколько байт в килобайте\? Ответ вводят сами\./);
    // plain words: no dash chains in the list (the 21.10 rules)
    expect(folded.textContent).not.toMatch(/ — /);
    expect(view.container.textContent).not.toMatch(/пишут словами/);
  });

  it('signed out: straight to the sign-in, without asking for the chats first (live check r2, N5)', async () => {
    auth.user = null;
    await open('/live/new?c=c1');
    expect(screen.getByText('Вход')).toBeInTheDocument();
    expect(fetchTelegramGroups).not.toHaveBeenCalled();
  });

  it('«Назвать в чате трёх лучших» only when a chat is bound to the exam', async () => {
    await open('/live/new?c=c1');
    expect(screen.queryByText('Назвать в чате трёх лучших')).toBeNull();
    cleanup();
    groups.list = [{ chatId: -1, title: '3-ПО' }];
    await open('/live/new?c=c1');
    expect(screen.getByText('Назвать в чате трёх лучших')).toBeInTheDocument();
    const names = screen.getByRole('radiogroup', { name: 'Назвать в чате трёх лучших' });
    fireEvent.click(within(names).getByRole('radio', { name: 'Да' }));
    expect(within(names).getByRole('radio', { name: 'Да' })).toHaveAttribute('aria-checked', 'true');
  });

  it('a real test (five options, pictures): the mini-game stays on, the arena has a zone for every option; all of it plays', async () => {
    bank.questions = REAL;
    const create = vi.spyOn(server, 'create');
    const view = await open('/live/new?c=c1');
    const mini = screen.getByRole('radiogroup', { name: 'Мини-игра с движением' });
    expect(within(mini).getByRole('radio', { name: 'Каждые 5 вопросов' })).toHaveAttribute('aria-checked', 'true');
    expect(view.container.querySelector('.lvs-note')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Играть без мини-игры' })).toBeNull();
    // only the seven-option question is left out, with its own reason
    const folded = view.container.querySelector('details.lvs-skipped')!;
    expect(folded.querySelector('summary')?.textContent).toMatch(/1\s+вопрос не войдёт в игру/);
    expect(folded.textContent).toMatch(/2–6 вариантами/);
    expect(folded.textContent).toMatch(/Семь вариантов Вариантов меньше двух или больше шести\./);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Открыть комнату' }));
      await Promise.resolve();
    });
    expect(create.mock.calls[0][1]).toMatchObject({ mode: 'boss', stand_every: 5 });
  });

  it('«Встань на ответ» takes the same questions as the battle', async () => {
    bank.questions = REAL;
    const view = await open('/live/new?c=c1&mode=stand');
    const folded = view.container.querySelector('details.lvs-skipped')!;
    expect(folded.querySelector('summary')?.textContent).toMatch(/1\s+вопрос не войдёт в игру/);
    expect(view.container.querySelector('.lvs-note')).toBeNull();
  });

  it('a test of four-option questions keeps the mini-game and says nothing more', async () => {
    const view = await open('/live/new?c=c1');
    expect(within(screen.getByRole('radiogroup', { name: 'Мини-игра с движением' })).getByRole('radio', { name: 'Каждые 5 вопросов' })).toHaveAttribute('aria-checked', 'true');
    expect(view.container.querySelector('.lvs-note')).toBeNull();
  });

  it('«Без спешки»: off by default; on, it hides «Очки за скорость» and sends calm with no points for speed; not in «Встань на ответ»', async () => {
    const create = vi.spyOn(server, 'create');
    await open('/live/new?c=c1');
    const calm = screen.getByRole('radiogroup', { name: 'Без спешки' });
    expect(within(calm).getByRole('radio', { name: 'Нет' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('radiogroup', { name: 'Очки за скорость' })).toBeInTheDocument();
    fireEvent.click(within(calm).getByRole('radio', { name: 'Да' }));
    expect(screen.queryByRole('radiogroup', { name: 'Очки за скорость' })).toBeNull();
    expect(screen.getByText(/Очки только за верные ответы: без бонуса за скорость и серию/)).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Открыть комнату' }));
      await Promise.resolve();
    });
    expect(create.mock.calls[0][1]).toMatchObject({ mode: 'boss', calm: true, speed: false });
  });

  it('without «Без спешки» the settings are as before (no calm key)', async () => {
    const create = vi.spyOn(server, 'create');
    await open('/live/new?c=c1');
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Открыть комнату' }));
      await Promise.resolve();
    });
    expect(create.mock.calls[0][1]).toMatchObject({ speed: true });
    expect(create.mock.calls[0][1]).not.toHaveProperty('calm');
    cleanup();
    await open('/live/new?c=c1');
    fireEvent.click(within(screen.getByRole('radiogroup', { name: 'Мини-игра с движением' })).getByRole('radio', { name: 'Все вопросы' }));
    expect(screen.queryByRole('radiogroup', { name: 'Без спешки' })).toBeNull();
  });
});

describe('`time=` of the address (from «Отправить»)', () => {
  it('is taken when that game has it, else the game starts from its own', () => {
    const of = (query: string) => timeOf(new URLSearchParams(query));
    expect([of('c=1'), of('time=30'), of('time=10'), of('time=7'), of('mini=all&time=10'), of('mini=all&time=30')]).toEqual([20, 30, 10, 20, 15, 30]);
  });
});

describe('«Какая»: which movement game', () => {
  const mini = () => screen.getByRole('radiogroup', { name: 'Мини-игра с движением' });
  const pick = (name: string) => fireEvent.click(within(mini()).getByRole('radio', { name }));
  const kind = () => screen.getByRole('combobox', { name: 'Какая мини-игра' });
  const choose = (name: string) => {
    fireEvent.click(kind());
    fireEvent.click(within(screen.getByRole('listbox', { name: 'Какая мини-игра' })).getByRole('option', { name }));
  };
  const card = (): string[] => {
    const text = document.querySelector('.lvs-game-text')!;
    return [text.querySelector('h2')!.textContent!, text.querySelector('p')!.textContent!.replace('Весь класс бьёт монстра верными ответами. ', '')];
  };
  const start = async () => {
    const create = vi.spyOn(server, 'create');
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Открыть комнату' }));
      await Promise.resolve();
    });
    return create.mock.lastCall![1];
  };

  it('switched off: no choice, today’s words, and a kind in the address changes nothing and is not sent', async () => {
    await open('/live/new?c=c1&kind=snow');
    expect(screen.queryByRole('combobox')).toBeNull();
    expect(screen.queryByText('Какая')).toBeNull();
    expect(card()).toEqual(['Битва с монстром', 'На вопросе 4 ученики бегут на верный ответ.']);
    pick('Все вопросы');
    expect(card()).toEqual(['Встань на ответ', 'Ученики бегут на верный ответ. Остальной пол проваливается.']);
    expect(await start()).not.toHaveProperty('round_kind');
  });

  it('five choices, «Все по очереди» first; hidden for «Нет», and the pick is still there after it', async () => {
    flags.kindPick = true;
    await open('/live/new?c=c1');
    expect(kind()).toHaveTextContent('Все по очереди');
    fireEvent.click(kind());
    expect(within(screen.getByRole('listbox')).getAllByRole('option').map((o) => o.textContent)).toEqual([
      'Все по очереди',
      'Встань на ответ',
      'Убеги от Дедлайна',
      'Полоса препятствий',
      'Снежки',
    ]);
    fireEvent.click(screen.getByRole('option', { name: 'Снежки' }));
    pick('Нет');
    expect(screen.queryByRole('combobox')).toBeNull();
    expect(card()[1]).toBe('За ошибку игрок замерзает.');
    pick('Каждые 3 вопроса');
    expect(kind()).toHaveTextContent('Снежки');
  });

  it('works from the keyboard: arrows and Enter', async () => {
    flags.kindPick = true;
    await open('/live/new?c=c1');
    kind().focus();
    for (const key of ['ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'Enter']) fireEvent.keyDown(kind(), { key });
    expect(kind()).toHaveTextContent('Полоса препятствий');
    expect(kind()).toHaveFocus();
  });

  it('the card tells a battle’s mini-game by the pick, and «Все вопросы» by its own name', async () => {
    flags.kindPick = true;
    await open('/live/new?c=c1');
    const told: Record<string, string[]> = {};
    for (const name of ['Встань на ответ', 'Убеги от Дедлайна', 'Полоса препятствий', 'Снежки', 'Все по очереди']) {
      choose(name);
      pick('Каждые 5 вопросов');
      const battle = card();
      expect(battle[0]).toBe('Битва с монстром');
      pick('Все вопросы');
      told[name] = [battle[1], ...card()];
    }
    expect(told).toEqual({
      'Все по очереди': ['На вопросе 4 будет мини-игра.', 'Мини-игры', 'На каждом вопросе мини-игра. Ученики бегают, бросают снежки и убегают от Дедлайна.'],
      'Встань на ответ': ['На вопросе 4 ученики бегут на верный ответ.', 'Встань на ответ', 'Ученики бегут на верный ответ. Остальной пол проваливается.'],
      'Убеги от Дедлайна': ['На вопросе 4 ученики убегают от Дедлайна.', 'Убеги от Дедлайна', 'Ученики убегают от Дедлайна и встают на верный ответ.'],
      'Полоса препятствий': ['На вопросе 4 ученики бегут к воротам через препятствия.', 'Полоса препятствий', 'Ученики бегут к воротам с верным ответом. На пути вертушки и мячи.'],
      'Снежки': ['На вопросе 4 ученики бросают снежки в вагоны.', 'Снежки', 'Ученики бросают снежки в вагон с верным ответом. Дедлайн бросает в ответ.'],
    });
  });

  it('the skipped text answers of «Все вопросы» are not put down to «Встань на ответ» when another game is picked', async () => {
    flags.kindPick = true;
    const more = PLAIN.filter((q) => !q.skip).map((q) => ({ ...q, playSkip: null, standSkip: null }));
    bank.questions = [...more, { id: 't', text: 'Назовите столицу', skip: 'short', wideSkip: 'short', playSkip: null, standSkip: 'short' }];
    await open('/live/new?c=c1&mode=stand&kind=stand');
    const why = () => document.querySelector('.lvs-skipped summary')!.textContent;
    expect(why()).toContain('В «Встань на ответ» идут вопросы с 2–6 вариантами.');
    choose('Снежки');
    expect(why()).toMatch(/1\s+вопрос не войдёт в игру\s*Нужны вопросы с 2–6 вариантами\.$/);
  });

  it('is sent with the game: a named kind in a battle and in «Все вопросы», nothing for «Все по очереди» or «Нет»', async () => {
    flags.kindPick = true;
    await open('/live/new?c=c1');
    choose('Полоса препятствий');
    expect(await start()).toMatchObject({ mode: 'boss', stand_every: 5, round_kind: 'track' });
    cleanup();
    await open('/live/new?c=c1&mode=stand&kind=snow');
    expect(kind()).toHaveTextContent('Снежки');
    expect(await start()).toMatchObject({ mode: 'stand', round_kind: 'snow' });
    cleanup();
    await open('/live/new?c=c1&kind=tower');
    expect(kind()).toHaveTextContent('Все по очереди');
    expect(await start()).not.toHaveProperty('round_kind');
    cleanup();
    await open('/live/new?c=c1&mini=none&kind=chase');
    expect(await start()).not.toHaveProperty('round_kind');
  });
});
