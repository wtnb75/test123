// The look of the board growing (docs/spec/board-expansion.md "growth effect"). The logical board is already
// the new one; this only says at what size to draw it. Phaser-free: the time is passed in.
import { PARAMS } from '../params';
import { cellSizeOf } from './layout';
import { NEXT_EFFECT_MS } from './staging';

export interface BoardSize {
    cols: number;
    rows: number;
}

export interface GrowthFrame {
    /** Cell size to draw with. */
    cell: number;
    /** Opacity of the added columns / rows. */
    addedAlpha: number;
}

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
const easeInOut = (p: number): number => (1 - Math.cos(Math.PI * p)) / 2;

/**
 * One growth: the old cells keep their size while the cleared line glows, ease to the new size while it
 * shrinks, and only then do the added cells fade in (so nothing reaches outside the canvas).
 */
export class BoardGrowth {
    private run: { from: BoardSize; toCell: number; startedAt: number } | null = null;

    start(from: BoardSize, toCols: number, now: number): void {
        this.run = { from, toCell: cellSizeOf(toCols), startedAt: now };
    }

    get active(): boolean {
        return this.run !== null;
    }

    /** What to draw at `now`, or null when no growth is playing. The last frame ends the growth. */
    at(now: number): GrowthFrame | null {
        if (!this.run) return null;
        const { from, toCell, startedAt } = this.run;
        const t = now - startedAt;
        const fromCell = cellSizeOf(from.cols);
        const cell = fromCell + (toCell - fromCell) * easeInOut(clamp01((t - PARAMS.glowMs) / PARAMS.clearMs));
        const addedAlpha = clamp01((t - NEXT_EFFECT_MS) / PARAMS.growFadeMs);
        if (addedAlpha === 1) this.run = null;
        return { cell, addedAlpha };
    }

    /** Whether the cell (x, y) is one the playing growth adds. */
    isAdded(x: number, y: number): boolean {
        return this.run !== null && (x >= this.run.from.cols || y >= this.run.from.rows);
    }

    /** Ends the growth at once (an input completed it, or the effect is dropped). */
    finish(): void {
        this.run = null;
    }
}
