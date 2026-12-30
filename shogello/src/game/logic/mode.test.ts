import { describe, expect, it } from 'vitest';
import { DEFAULT_MODE, GAME_MODES, MODE_KEY, modeAfterKey, parseMode } from './mode';

describe('parseMode', () => {
    it('defaults to the CPU game for a missing or unknown stored value', () => {
        expect(DEFAULT_MODE).toBe('cpu');
        expect(MODE_KEY).toBe('gameMode');
        expect(GAME_MODES).toEqual(['cpu', 'hotseat']);
        expect(parseMode(undefined)).toBe('cpu');
        expect(parseMode(null)).toBe('cpu');
        expect(parseMode('two players')).toBe('cpu');
        expect(parseMode(1)).toBe('cpu');
    });

    it('reads both known modes', () => {
        expect(parseMode('cpu')).toBe('cpu');
        expect(parseMode('hotseat')).toBe('hotseat');
    });
});

describe('modeAfterKey', () => {
    it('toggles between the two modes on Up and Down', () => {
        expect(modeAfterKey('cpu', 'ArrowUp')).toBe('hotseat');
        expect(modeAfterKey('cpu', 'ArrowDown')).toBe('hotseat');
        expect(modeAfterKey('hotseat', 'ArrowUp')).toBe('cpu');
        expect(modeAfterKey('hotseat', 'ArrowDown')).toBe('cpu');
    });

    it('leaves the mode alone on any other key', () => {
        for (const key of ['ArrowLeft', 'ArrowRight', 'Enter', ' ', '1']) {
            expect(modeAfterKey('cpu', key)).toBe('cpu');
            expect(modeAfterKey('hotseat', key)).toBe('hotseat');
        }
    });
});
