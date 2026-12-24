import { describe, expect, it } from 'vitest';
import { PARAMS } from '../params';
import { BoardGrowth } from './boardGrowth';
import { NEXT_EFFECT_MS } from './staging';

const T0 = 1000;
const grown = (cols: number, rows: number, toCols: number): BoardGrowth => {
    const g = new BoardGrowth();
    g.start({ cols, rows }, toCols, T0);
    return g;
};

describe('BoardGrowth', () => {
    it('is inactive until started', () => {
        const g = new BoardGrowth();
        expect(g.active).toBe(false);
        expect(g.at(T0)).toBeNull();
        expect(g.isAdded(0, 0)).toBe(false);
    });

    it.each([
        ['5x6 -> 6x6', 5, 6, 6, 80, 73, 66],
        ['6x7 -> 7x7', 6, 7, 7, 66, 61, 56],
        ['6x6 -> 6x7 (same cell size)', 6, 6, 6, 66, 66, 66],
    ])('%s: the cell size holds, then eases to the new one', (_, cols, rows, toCols, from, mid, to) => {
        const g = grown(cols, rows, toCols);
        expect(g.at(T0)).toEqual({ cell: from, addedAlpha: 0 });
        expect(g.at(T0 + PARAMS.glowMs)?.cell).toBe(from);
        expect(g.at(T0 + PARAMS.glowMs + PARAMS.clearMs / 2)?.cell).toBeCloseTo(mid);
        expect(g.at(T0 + NEXT_EFFECT_MS)).toEqual({ cell: to, addedAlpha: 0 });
    });

    it('starts and ends the resize slowly', () => {
        const g = grown(5, 6, 6);
        const quarter = g.at(T0 + PARAMS.glowMs + PARAMS.clearMs / 4)?.cell ?? 0;
        expect(quarter).toBeCloseTo(80 - 14 * (0.5 - Math.SQRT2 / 4));
    });

    it('fades the added cells in only after the resize', () => {
        const g = grown(5, 6, 6);
        expect(g.at(T0 + NEXT_EFFECT_MS + PARAMS.growFadeMs / 2)).toEqual({ cell: 66, addedAlpha: 0.5 });
        expect(g.active).toBe(true);
        expect(g.at(T0 + NEXT_EFFECT_MS + PARAMS.growFadeMs)).toEqual({ cell: 66, addedAlpha: 1 });
        expect(g.active).toBe(false);
        expect(g.at(T0 + NEXT_EFFECT_MS + PARAMS.growFadeMs + 1)).toBeNull();
    });

    it('knows which cells are added', () => {
        const g = grown(6, 6, 6);
        expect(g.isAdded(5, 5)).toBe(false);
        expect(g.isAdded(0, 6)).toBe(true);
        expect(grown(5, 6, 6).isAdded(5, 0)).toBe(true);
    });

    it('is over at once when finished', () => {
        const g = grown(5, 6, 6);
        g.finish();
        expect(g.active).toBe(false);
        expect(g.at(T0)).toBeNull();
        expect(g.isAdded(5, 0)).toBe(false);
    });
});
