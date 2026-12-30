import { GAME_HEIGHT, GAME_WIDTH } from './constants';

// The GameOver screen's TITLE button and what a tap does (docs/spec.md "GameOver 画面").
export const GAME_OVER_TITLE = {
    x: GAME_WIDTH / 2,
    y: 590,
    width: 200,
    height: 64,
    font: 30
} as const;

export type GameOverAction = 'retry' | 'title';

/** A tap inside the TITLE button (including its edges) goes to the Title; any other tap retries. */
export function gameOverTapAction(x: number, y: number): GameOverAction {
    const left = GAME_OVER_TITLE.x - GAME_OVER_TITLE.width / 2;
    const right = GAME_OVER_TITLE.x + GAME_OVER_TITLE.width / 2;
    const top = GAME_OVER_TITLE.y - GAME_OVER_TITLE.height / 2;
    const bottom = GAME_OVER_TITLE.y + GAME_OVER_TITLE.height / 2;
    return x >= left && x <= right && y >= top && y <= bottom ? 'title' : 'retry';
}

/** Keeps the button (and the "Game Over" screen's layout) inside the fixed logical screen. */
export const gameOverTitleButtonInScreen = (): boolean => {
    const left = GAME_OVER_TITLE.x - GAME_OVER_TITLE.width / 2;
    const right = GAME_OVER_TITLE.x + GAME_OVER_TITLE.width / 2;
    const top = GAME_OVER_TITLE.y - GAME_OVER_TITLE.height / 2;
    const bottom = GAME_OVER_TITLE.y + GAME_OVER_TITLE.height / 2;
    return left >= 0 && top >= 0 && right <= GAME_WIDTH && bottom <= GAME_HEIGHT;
};
