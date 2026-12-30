import { describe, expect, it } from 'vitest';
import {
    CHAR_W,
    GUIDE_ALPHA_MIN,
    GUIDE_KEY_GAP,
    GUIDE_KEY_H,
    GUIDE_KEY_W,
    GUIDE_PULSE_MS,
    GUIDE_RING_PAD,
    GUIDE_SHOW_MS,
    SCREEN_WIDTH,
    WORD_H,
} from '../params';
import { fallDistanceFor, wordYFor } from './screen';
import { firstMoveGuide, guidePulse } from './startGuide';
import type { Word } from './round';

const word = (id: number, text: string, x: number, p: number): Word => ({ id, text, x, p, typed: 0 });
const D240 = fallDistanceFor(240);

describe('guidePulse', () => {
    it('rises from 0 at the start to 1 at half the period and back to 0 at the period', () => {
        expect(guidePulse(0)).toBeCloseTo(0, 9);
        expect(guidePulse(GUIDE_PULSE_MS / 2)).toBeCloseTo(1, 9);
        expect(guidePulse(GUIDE_PULSE_MS)).toBeCloseTo(0, 9);
        expect(guidePulse(GUIDE_PULSE_MS / 4)).toBeCloseTo(0.5, 9);
    });

    it('loops every period and wraps negative times', () => {
        expect(guidePulse(1250)).toBeCloseTo(guidePulse(50), 9);
        expect(guidePulse(-50)).toBeCloseTo(guidePulse(GUIDE_PULSE_MS - 50), 9);
        expect(guidePulse(-GUIDE_PULSE_MS)).toBeCloseTo(0, 9);
    });
});

describe('firstMoveGuide', () => {
    const input = (over: Partial<Parameters<typeof firstMoveGuide>[0]> = {}) => ({
        phase: 'playing' as const,
        words: [word(1, 'cat', 10, 0.5)],
        done: false,
        elapsedMs: 0,
        fallDistance: D240,
        ...over,
    });

    it('hides before a word appears, once the first key was pressed, while ending and after 6 s', () => {
        expect(firstMoveGuide(input({ words: [] })).visible).toBe(false);
        expect(firstMoveGuide(input({ done: true })).visible).toBe(false);
        expect(firstMoveGuide(input({ phase: 'ending' })).visible).toBe(false);
        expect(firstMoveGuide(input({ elapsedMs: GUIDE_SHOW_MS })).visible).toBe(false);
        expect(firstMoveGuide(input({ elapsedMs: GUIDE_SHOW_MS + 1 })).visible).toBe(false);
        expect(firstMoveGuide(input({ elapsedMs: GUIDE_SHOW_MS - 1 })).visible).toBe(true);
        expect(firstMoveGuide(input({ elapsedMs: -1 })).visible).toBe(false);
    });

    it('targets the lowest word (largest progress; the older one on a tie) and shows its first letter', () => {
        const lower = firstMoveGuide(input({ words: [word(1, 'cat', 10, 0.2), word(2, 'dog', 20, 0.7)] }));
        expect(lower.targetId).toBe(2);
        expect(lower.letter).toBe('d');

        const tie = firstMoveGuide(input({ words: [word(1, 'cat', 10, 0.5), word(2, 'dog', 20, 0.5)] }));
        expect(tie.targetId).toBe(1);
        expect(tie.letter).toBe('c');
    });

    it('draws a ring around the word and a keycap with its first letter to the right when there is room', () => {
        const g = firstMoveGuide(input());
        const y = wordYFor(0.5, D240); // 116
        expect(g.visible).toBe(true);
        expect(g.ring).toEqual({ x: 10 - 4 - GUIDE_RING_PAD, y: y - GUIDE_RING_PAD, width: 3 * CHAR_W + 8 + 2 * GUIDE_RING_PAD, height: WORD_H + 2 * GUIDE_RING_PAD });
        expect(g.key).toEqual({ x: 10 + 3 * CHAR_W + GUIDE_KEY_GAP, y: y + WORD_H / 2 - GUIDE_KEY_H / 2, width: GUIDE_KEY_W, height: GUIDE_KEY_H });
        expect(g.alpha).toBeCloseTo(GUIDE_ALPHA_MIN, 9); // pulse 0 at t = 0
        expect(firstMoveGuide(input({ elapsedMs: GUIDE_PULSE_MS / 2 })).alpha).toBeCloseTo(1, 9);
    });

    it('moves the keycap to the left of a word near the right edge, inside the screen', () => {
        const x = SCREEN_WIDTH - 8 - 3 * CHAR_W; // 313: the rightmost a 3-letter word can be
        const g = firstMoveGuide(input({ words: [word(1, 'cat', x, 0.5)] }));
        expect(g.key.x).toBe(x - GUIDE_KEY_GAP - GUIDE_KEY_W);
        expect(g.key.x).toBeGreaterThanOrEqual(8);
        expect(g.ring.x + g.ring.width).toBeLessThanOrEqual(SCREEN_WIDTH);
    });

    it('stays inside the screen for a word at the top or on the floor at the smallest height', () => {
        for (const p of [0, 0.5, 1]) {
            for (const x of [8, SCREEN_WIDTH - 8 - 8 * CHAR_W]) {
                const g = firstMoveGuide(input({ words: [word(1, 'airplane', x, p)] }));
                expect(g.ring.x).toBeGreaterThanOrEqual(0);
                expect(g.ring.x + g.ring.width).toBeLessThanOrEqual(SCREEN_WIDTH);
                expect(g.ring.y).toBeGreaterThanOrEqual(0);
                expect(g.ring.y + g.ring.height).toBeLessThanOrEqual(240);
                expect(g.key.x).toBeGreaterThanOrEqual(0);
                expect(g.key.x + g.key.width).toBeLessThanOrEqual(SCREEN_WIDTH);
                expect(g.key.y).toBeGreaterThanOrEqual(0);
                expect(g.key.y + g.key.height).toBeLessThanOrEqual(240);
            }
        }
    });
});
