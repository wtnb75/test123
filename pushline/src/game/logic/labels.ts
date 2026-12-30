// The words and symbols the screens show (AGENTS.md 4.7): numbers, symbols and common English words only.
// The game name and the shared game-list link are handled by the scenes.

/** Marks the shortest-clear bonus, both in the HUD popup and in the Result row. */
export const STAR = '\u2605';

/** The moves counter (moves left / the cap). */
export const movesLabel = (moves: number, maxMoves: number): string => `MOVES ${moves}/${maxMoves}`;

/** The line count (the score), in the HUD and on Result. */
export const linesLabel = (lines: number): string => `LINES ${lines}`;

/** The number of shortest-clear bonuses earned in the run, on Result. */
export const shortestLabel = (count: number): string => `${STAR} ${count}`;

export const GAME_OVER = 'GAME OVER';
export const RETRY = 'RETRY';
export const TITLE = 'TITLE';
