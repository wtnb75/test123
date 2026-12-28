import { BOARD_SIZE, PROMOTE_ZONE } from '../params';
import { type Board, type Cell, inBoard, type Owner, type Piece } from './board';

/** A move of a piece (`from` set) or the placing of a stone (`from` null). */
export interface Move {
    from: Cell | null;
    to: Cell;
    promote: boolean;
}

/** Whether two moves are the same (same origin, destination and promotion). */
export const sameMove = (a: Move, b: Move): boolean =>
    a.promote === b.promote &&
    a.to.x === b.to.x &&
    a.to.y === b.to.y &&
    (a.from === null ? b.from === null : b.from !== null && a.from.x === b.from.x && a.from.y === b.from.y);

type Step = readonly [number, number];
interface Reach {
    steps: readonly Step[];
    slide: boolean;
}

const ORTHO: readonly Step[] = [[0, -1], [0, 1], [-1, 0], [1, 0]];
const DIAG: readonly Step[] = [[-1, -1], [1, -1], [-1, 1], [1, 1]];
export const ALL_DIRECTIONS: readonly Step[] = [...ORTHO, ...DIAG];

/** Where a piece can go, written for the player (forward = -y) and mirrored for the CPU. */
function reaches(piece: Piece): Reach[] {
    const f = piece.owner === 0 ? 1 : -1;
    const fwd = (dx: number, dy: number): Step => [dx, dy * f];
    const gold: Step[] = [fwd(0, -1), fwd(-1, -1), fwd(1, -1), fwd(-1, 0), fwd(1, 0), fwd(0, 1)];
    if (piece.promoted) {
        if (piece.kind === 'R') return [{ steps: ORTHO, slide: true }, { steps: DIAG, slide: false }];
        if (piece.kind === 'B') return [{ steps: DIAG, slide: true }, { steps: ORTHO, slide: false }];
        return [{ steps: gold, slide: false }];
    }
    switch (piece.kind) {
        case 'K':
            return [{ steps: ALL_DIRECTIONS, slide: false }];
        case 'R':
            return [{ steps: ORTHO, slide: true }];
        case 'B':
            return [{ steps: DIAG, slide: true }];
        case 'G':
            return [{ steps: gold, slide: false }];
        case 'S':
            return [{ steps: [fwd(0, -1), fwd(-1, -1), fwd(1, -1), fwd(-1, 1), fwd(1, 1)], slide: false }];
        case 'N':
            return [{ steps: [fwd(-1, -2), fwd(1, -2)], slide: false }];
        case 'L':
            return [{ steps: [fwd(0, -1)], slide: true }];
        case 'P':
            return [{ steps: [fwd(0, -1)], slide: false }];
        case 'O':
            return [];
    }
}

/** Whether row `y` is in `owner`'s promotion zone (the enemy's `PROMOTE_ZONE` rows). */
export const inPromotionZone = (owner: Owner, y: number): boolean =>
    owner === 0 ? y < PROMOTE_ZONE : y >= BOARD_SIZE - PROMOTE_ZONE;

const canPromote = (piece: Piece): boolean => !piece.promoted && piece.kind !== 'K' && piece.kind !== 'G' && piece.kind !== 'O';

/** A pawn / lance on the last row, or a knight on the last two rows, would never move again. */
function wouldBeStuck(piece: Piece, y: number): boolean {
    if (piece.promoted) return false;
    const last = piece.owner === 0 ? 0 : BOARD_SIZE - 1;
    const second = piece.owner === 0 ? 1 : BOARD_SIZE - 2;
    if (piece.kind === 'P' || piece.kind === 'L') return y === last;
    if (piece.kind === 'N') return y === last || y === second;
    return false;
}

/**
 * Every move of the piece at (x, y). A destination is an empty cell or an enemy piece (which is then taken);
 * a sliding piece goes no further than the first piece it meets. A promotable move comes as two moves (promote or not); one that would leave the
 * piece stuck comes only as the promoting move.
 */
export function movesOf(board: Board, x: number, y: number): Move[] {
    const piece = board[y][x];
    if (!piece) return [];
    const out: Move[] = [];
    const from = { x, y };
    for (const { steps, slide } of reaches(piece)) {
        for (const [dx, dy] of steps) {
            let tx = x + dx;
            let ty = y + dy;
            while (inBoard(tx, ty) && board[ty][tx]?.owner !== piece.owner) {
                const mayPromote = canPromote(piece) && (inPromotionZone(piece.owner, ty) || inPromotionZone(piece.owner, y));
                if (!(mayPromote && wouldBeStuck(piece, ty))) out.push({ from, to: { x: tx, y: ty }, promote: false });
                if (mayPromote) out.push({ from, to: { x: tx, y: ty }, promote: true });
                if (!slide || board[ty][tx] !== null) break;
                tx += dx;
                ty += dy;
            }
        }
    }
    return out;
}

/** Cells that flip if `owner` has a piece at (x, y): enemy runs closed by one of `owner`'s own pieces. */
export function flippedBy(board: Board, x: number, y: number, owner: Owner): Cell[] {
    const flips: Cell[] = [];
    for (const [dx, dy] of ALL_DIRECTIONS) {
        const run: Cell[] = [];
        let cx = x + dx;
        let cy = y + dy;
        while (inBoard(cx, cy) && board[cy][cx] !== null && board[cy][cx]!.owner !== owner) {
            run.push({ x: cx, y: cy });
            cx += dx;
            cy += dy;
        }
        if (run.length > 0 && inBoard(cx, cy) && board[cy][cx]?.owner === owner) flips.push(...run);
    }
    return flips;
}

/** Empty cells where `owner` may place a stone: those where at least one piece would flip. */
export function dropsOf(board: Board, owner: Owner): Move[] {
    const out: Move[] = [];
    for (let y = 0; y < BOARD_SIZE; y++) {
        for (let x = 0; x < BOARD_SIZE; x++) {
            if (board[y][x] !== null) continue;
            // The stone itself is never an enemy of itself, so the flip scan can run with the cell still empty.
            if (flippedBy(board, x, y, owner).length > 0) out.push({ from: null, to: { x, y }, promote: false });
        }
    }
    return out;
}

/** Every legal move of `owner`: piece moves, and stone placements while `stock` > 0. */
export function allMoves(board: Board, owner: Owner, stock: number): Move[] {
    const out: Move[] = [];
    for (let y = 0; y < BOARD_SIZE; y++) {
        for (let x = 0; x < BOARD_SIZE; x++) {
            if (board[y][x]?.owner === owner) out.push(...movesOf(board, x, y));
        }
    }
    if (stock > 0) out.push(...dropsOf(board, owner));
    return out;
}
