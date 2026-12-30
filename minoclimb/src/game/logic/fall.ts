// A mino dropping down the field. Pure logic, no Phaser.
import { P } from '../params';
import { canPlace, type Grid, type Piece } from './board';
import { feetY, type Player } from './player';
import type { Plan } from './ai';

/**
 * Whether this placement hesitates once while falling (docs/spec.md "one mino's flow" 2). A fixed rule, no random
 * draw: a landing row shallower than HESITATE_MIN_ROWS never pauses; otherwise (7 × kind + 5 × rot + 3 × col) mod 10
 * below HESITATE_BELOW does.
 */
export const hesitates = (plan: Plan): boolean =>
    plan.row >= P.HESITATE_MIN_ROWS && (7 * plan.kind + 5 * plan.rot + 3 * plan.col) % P.HESITATE_MOD < P.HESITATE_BELOW;

export interface FallResult {
    piece: Piece;
    /** Row the piece was fixed at, or null while it is still falling. */
    lockedRow: number | null;
    crushed: boolean;
}

/** Slack for floating point error when the body's center sits exactly on a column boundary. */
const CENTER_SLACK = 1e-9;

/** True when the cell at column `left`, rows [top, top + 1) overlaps the player's rectangle (touching does not count). */
const cellOverlapsBody = (left: number, top: number, pl: Player): boolean =>
    pl.x < left + 1 && pl.x + P.PLAYER_W > left && pl.y < top + 1 && feetY(pl) > top;

/** True when any cell of the piece overlaps the player's rectangle (touching edges do not count). */
export const pieceCrushesPlayer = (piece: Piece, pl: Player): boolean =>
    piece.cells.some(({ c, r }) => cellOverlapsBody(piece.col + c, piece.y + r, pl));

/**
 * The crush test of a mino that is still falling (docs/spec/falling-side-wall.md): a cell overlaps the body AND the
 * body's center is inside the cell's column (left edge included, right edge not). A body that only reaches into the
 * cell with its edge is not crushed. The landing position keeps using `pieceCrushesPlayer` (any overlap).
 */
export const pieceCrushesBody = (piece: Piece, pl: Player): boolean => {
    const center = pl.x + P.PLAYER_W / 2 + CENTER_SLACK;
    return piece.cells.some(({ c, r }) => {
        const left = piece.col + c;
        return cellOverlapsBody(left, piece.y + r, pl) && left <= center && center < left + 1;
    });
};

/**
 * Drops the piece by DROP_SPEED * dt in sub-steps of at most SUBSTEP_MAX cells, so it can't tunnel.
 * The crush test runs at every sub-step and at the clamped landing position; a crush wins over a lock.
 * `sideWall` false is the old rule (any overlap while falling crushes), kept as a test baseline.
 */
export const stepPiece = (
    grid: Grid, piece: Piece, dt: number, player: Player, sideWall = true,
): FallResult => {
    const crushes = sideWall ? pieceCrushesBody : pieceCrushesPlayer;
    let y = piece.y;
    let remaining = P.DROP_SPEED * dt;
    for (;;) {
        const base = Math.floor(y);
        if (!canPlace(grid, piece.cells, piece.col, base + 1)) {
            return settle(piece, base, player);
        }
        const step = Math.min(remaining, P.SUBSTEP_MAX);
        const newY = y + step;
        const newBase = Math.floor(newY);
        if (newBase > base && !canPlace(grid, piece.cells, piece.col, newBase + 1)) {
            return settle(piece, newBase, player);
        }
        y = newY;
        remaining -= step;
        const moved = { ...piece, y };
        if (crushes(moved, player)) return { piece: moved, lockedRow: null, crushed: true };
        if (remaining <= 1e-9) return { piece: moved, lockedRow: null, crushed: false };
    }
};

/** Clamp the piece to its landing row and decide: crushed there, or fixed. */
const settle = (piece: Piece, row: number, player: Player): FallResult => {
    const landed = { ...piece, y: row };
    if (pieceCrushesPlayer(landed, player)) return { piece: landed, lockedRow: null, crushed: true };
    return { piece: landed, lockedRow: row, crushed: false };
};
