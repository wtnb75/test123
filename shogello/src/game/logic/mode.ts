/** How a game is played: against the CPU, or two people alternating on one device (docs/spec/hotseat.md). */
export type GameMode = 'cpu' | 'hotseat';

export const DEFAULT_MODE: GameMode = 'cpu';

/** Key under which the chosen mode is kept for the lifetime of the page (Phaser's game-wide registry). */
export const MODE_KEY = 'gameMode';

/** The modes in the order of the Title choice row. */
export const GAME_MODES: readonly GameMode[] = ['cpu', 'hotseat'];

/** A stored value that is not a known mode falls back to the default. */
export const parseMode = (value: unknown): GameMode => GAME_MODES.find((mode) => mode === value) ?? DEFAULT_MODE;

/** The mode after Up / Down on Title: it switches to the other mode; any other key leaves it as it is. */
export function modeAfterKey(current: GameMode, key: string): GameMode {
    if (key !== 'ArrowUp' && key !== 'ArrowDown') return current;
    return current === 'cpu' ? 'hotseat' : 'cpu';
}
