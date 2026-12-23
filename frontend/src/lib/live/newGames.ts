/**
 * Whether «Полоса препятствий» and «Снежки» are out: the one switch for the landing (components/home3/games.ts) and the
 * page «Игры» (components/games/copyGames.ts re-exports it). On only when each of the five games has its recordings. A file
 * of its own, so the landing reads it without the games' words.
 */
export const NEW_GAMES_READY: boolean = false;
