import { describe, expect, it } from 'vitest';
import { GAME_OVER, linesLabel, movesLabel, RETRY, shortestLabel, STAR, TITLE } from './labels';

const JAPANESE = /[\u3000-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uff00-\uffef]/u;

describe('screen labels (AGENTS.md 4.7)', () => {
    it('uses common words, numbers and symbols only', () => {
        expect(movesLabel(30, 40)).toBe('MOVES 30/40');
        expect(linesLabel(7)).toBe('LINES 7');
        expect(shortestLabel(3)).toBe('\u2605 3');
        expect(STAR).toBe('\u2605');
        expect(GAME_OVER).toBe('GAME OVER');
        expect(RETRY).toBe('RETRY');
        expect(TITLE).toBe('TITLE');
    });

    it('contains no Japanese', () => {
        [movesLabel(40, 40), linesLabel(123), shortestLabel(0), GAME_OVER, RETRY, TITLE].forEach((s) => {
            expect(s).not.toMatch(JAPANESE);
        });
    });
});
