import { describe, expect, it } from 'vitest';
import { GAME_HEIGHT, GAME_WIDTH } from './constants';
import { GAME_OVER_TITLE, gameOverTapAction, gameOverTitleButtonInScreen } from './gameOver';

describe('GameOver TITLE button', () => {
    it('is centred on the logical screen at (240, 590) with size 200 x 64', () => {
        expect(GAME_OVER_TITLE).toEqual({ x: 240, y: 590, width: 200, height: 64, font: 30 });
        expect(gameOverTitleButtonInScreen()).toBe(true);
    });

    it('returns title only inside the button rectangle, including its edges', () => {
        // Corners (140, 558) .. (340, 622).
        expect(gameOverTapAction(140, 558)).toBe('title');
        expect(gameOverTapAction(340, 558)).toBe('title');
        expect(gameOverTapAction(140, 622)).toBe('title');
        expect(gameOverTapAction(340, 622)).toBe('title');
        expect(gameOverTapAction(240, 590)).toBe('title');
        expect(gameOverTapAction(139.99, 590)).toBe('retry');
        expect(gameOverTapAction(340.01, 590)).toBe('retry');
        expect(gameOverTapAction(240, 557.99)).toBe('retry');
        expect(gameOverTapAction(240, 622.01)).toBe('retry');
    });

    it('retries on taps elsewhere on the screen (including the hint and corners)', () => {
        expect(gameOverTapAction(0, 0)).toBe('retry');
        expect(gameOverTapAction(240, 500)).toBe('retry'); // "Press R or Tap to Retry"
        expect(gameOverTapAction(GAME_WIDTH, GAME_HEIGHT)).toBe('retry');
        expect(gameOverTapAction(240, 270)).toBe('retry'); // GAME OVER
    });

    it('fits and gives at least a 44 CSS px tall target on 375 x 550', () => {
        // The game is 480 x 720 FIT: scale = min(375/480, 550/720) = 0.7639.
        const scale = Math.min(375 / GAME_WIDTH, 550 / GAME_HEIGHT);
        expect(scale).toBeLessThan(1);
        expect(GAME_OVER_TITLE.height * scale).toBeGreaterThanOrEqual(44);
        expect(GAME_OVER_TITLE.width * scale).toBeGreaterThanOrEqual(44);
        expect(GAME_OVER_TITLE.y + GAME_OVER_TITLE.height / 2).toBeLessThanOrEqual(GAME_HEIGHT);
    });
});
