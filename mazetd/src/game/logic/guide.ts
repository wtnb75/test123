// The first-placement finger guide (docs/spec.md "操作の案内"). The shared gesture-guide draws the hand
// and the tapping ring; this module picks the target cell and the game's guide numbers.
import { GestureGuide, type GuideParams } from 'gesture-guide';
import type { Board, CellPos } from './board';
import { findPath, getCell, getTerrain, hasPath, isGoal, isStart, setCell } from './board';
import { PLACE_GUIDE_FADE, PLACE_GUIDE_SHOW } from './config';

/** The guide's settings in shared gesture-guide terms (times in ms). */
export const PLACE_GUIDE_PARAMS: GuideParams = {
    timing: {
        dragMs: 0,
        tapMs: 1200,
        tapPeriodMs: 600,
        showMs: PLACE_GUIDE_SHOW * 1000,
        fadeMs: PLACE_GUIDE_FADE * 1000,
        dismissOnAction: true
    },
    geometry: { slideHalf: 0, trackHalf: 0, ringMin: 12, ringMax: 34 },
    style: {
        pressDepth: 4,
        finger: { size: 10, angle: 0, ring: 20, ringWidth: 4, ringAlpha: 0.85 },
        track: { width: 2, alpha: 0.5, arrowAlpha: 0.5, arrowHead: 8, arrowHalf: 6 },
        tapRingWidth: 5,
        tapRingAlpha: 0.85
    }
};

export function createPlaceGuide(): GestureGuide {
    return new GestureGuide(PLACE_GUIDE_PARAMS);
}

function canPlaceWall(board: Board, col: number, row: number): boolean {
    if (isStart(board, col, row) || isGoal(board, col, row)) return false;
    if (getCell(board, col, row) !== 'empty' || getTerrain(board, col, row) === 'rock') return false;
    setCell(board, col, row, 'wall');
    const ok = hasPath(board);
    setCell(board, col, row, 'empty');
    return ok;
}

/**
 * The cell the first-placement guide points at: a path cell near the middle (S and G excluded) where a
 * wall leaves a way from S to G, so placing it shows the path changing. Falls back to any other free cell
 * that can take a wall, or null when no cell can.
 */
export function firstPlaceTarget(board: Board): CellPos | null {
    const path = findPath(board) ?? [];
    const middle = Math.floor(path.length / 2);
    const candidates: CellPos[] = path
        .map((cell, i) => ({ cell, i }))
        .filter(({ i }) => i > 0 && i < path.length - 1)
        .sort((a, b) => Math.abs(a.i - middle) - Math.abs(b.i - middle) || a.i - b.i)
        .map(({ cell }) => cell);
    for (let row = 0; row < board.rows; row++) {
        for (let col = 0; col < board.cols; col++) candidates.push({ col, row });
    }
    for (const cell of candidates) {
        if (canPlaceWall(board, cell.col, cell.row)) return cell;
    }
    return null;
}
