// Which move the hint points at (docs/spec.md "ヒントの手"). Pure: no Phaser, no randomness, the board is not changed.
import {
    type Board,
    type Kinds,
    type Partners,
    type Pos,
    type SlideMove,
    RAINBOW,
    SLIDE_DIRS,
    hasMatch,
    isComboPair,
    oppositeSlide,
    slideDest,
    slideLine,
    swapPartners,
} from './board';
import { planClear } from './special';

/** Measuring a move only needs the count, so the colour swept by a caught colour stone is fixed. */
const measureRng = () => 0;

function swapIn<T>(grid: T[][], a: Pos, b: Pos): void {
    const t = grid[a.r][a.c];
    grid[a.r][a.c] = grid[b.r][b.c];
    grid[b.r][b.c] = t;
}

/**
 * The hint's move: among the moves that clear something, the one whose lower stone sits on the lowest row (largest
 * row number); then the one that counts the most stones in its first clear (special-stone and colour-stone effects
 * included); then the first in search order (top row, left to right, then the order of the swap rule).
 * The count is taken as if the earlier stone of the pair had been picked first. Returns null when stuck.
 */
export function findHint(board: Board, kinds: Kinds, partners: Partners = swapPartners): [Pos, Pos] | null {
    const rows = board.length;
    const cols = rows > 0 ? board[0].length : 0;
    const trial = board.map((row) => [...row]);
    const trialKinds = kinds.map((row) => [...row]);
    let best: { move: [Pos, Pos]; row: number; count: number } | null = null;
    for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
            const a = { r, c };
            for (const b of partners(a, rows, cols)) {
                if (b.r * cols + b.c < r * cols + c) continue; // each pair once, from its earlier stone
                swapIn(trial, a, b);
                swapIn(trialKinds, a, b);
                const rainbow =
                    trial[a.r][a.c] === RAINBOW || trial[b.r][b.c] === RAINBOW;
                const plan =
                    rainbow || isComboPair(trialKinds, a, b) || hasMatch(trial)
                        ? planClear(trial, trialKinds, [a, b], measureRng)
                        : null;
                swapIn(trial, a, b);
                swapIn(trialKinds, a, b);
                if (!plan) continue;
                const row = Math.max(a.r, b.r);
                // Strictly better only: a tie keeps the earlier move in search order.
                if (!best || row > best.row || (row === best.row && plan.count > best.count)) {
                    best = { move: [a, b], row, count: plan.count };
                }
            }
        }
    }
    return best ? best.move : null;
}

/**
 * The slide the hint points at (docs/spec/column-slide.md): among the slides that clear something, the one whose
 * grabbed stone sits on the lowest row, then the one that counts the most stones in its first clear, then the
 * first in search order (top row, left to right, right / down / left / up; starts that wrap are left to another
 * stone of the same line). Returns null when no slide clears.
 */
export function findSlideHint(board: Board, kinds: Kinds): SlideMove | null {
    const rows = board.length;
    const cols = rows > 0 ? board[0].length : 0;
    const trial = board.map((row) => [...row]);
    const trialKinds = kinds.map((row) => [...row]);
    let best: { move: SlideMove; row: number; count: number } | null = null;
    for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
            const from = { r, c };
            for (const dir of SLIDE_DIRS) {
                const dest = slideDest(from, dir, rows, cols);
                if (Math.abs(dest.r - r) + Math.abs(dest.c - c) !== 1) continue;
                const grabbedRainbow = trial[r][c] === RAINBOW;
                slideLine(trial, from, dir, trialKinds);
                let plan = null;
                if (grabbedRainbow || hasMatch(trial)) {
                    const swapped = grabbedRainbow ? [dest, slideDest(dest, dir, rows, cols)] : [dest];
                    plan = planClear(trial, trialKinds, swapped, measureRng);
                }
                slideLine(trial, from, oppositeSlide(dir), trialKinds);
                if (!plan) continue;
                if (!best || r > best.row || (r === best.row && plan.count > best.count)) {
                    best = { move: { from, dir }, row: r, count: plan.count };
                }
            }
        }
    }
    return best ? best.move : null;
}
