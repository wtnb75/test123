import { INITIAL_BACK_RANK, PARAMS, type PieceType } from './params';

export type Owner = 0 | 1; // 0 = player (bottom, moves up), 1 = CPU (top, moves down)

export interface Piece {
    t: PieceType;
    promoted: boolean;
    owner: Owner;
}

export type Board = (Piece | null)[][]; // board[y][x]

export interface Move {
    fx: number;
    fy: number;
    tx: number;
    ty: number;
    promote: boolean;
    /** Placing an Othello stone at (tx,ty); fx/fy are -1. */
    drop?: boolean;
}

export interface GameState {
    board: Board;
    /** Remaining stones per owner. */
    stock: [number, number];
    turn: Owner;
    plies: number;
    winner: Owner | 'draw' | null;
    reason: string;
}

const N = PARAMS.boardSize;

export function inBoard(x: number, y: number): boolean {
    return x >= 0 && y >= 0 && x < N && y < N;
}

export function buildInitialBoard(): Board {
    const b: Board = Array.from({ length: N }, () => Array<Piece | null>(N).fill(null));
    const p = (t: PieceType, owner: Owner): Piece => ({ t, promoted: false, owner });
    for (let x = 0; x < N; x++) {
        b[0][x] = p(INITIAL_BACK_RANK[x], 1);
        b[2][x] = p('P', 1);
        b[8][x] = p(INITIAL_BACK_RANK[x], 0);
        b[6][x] = p('P', 0);
    }
    b[1][1] = p('R', 1);
    b[1][7] = p('B', 1);
    b[7][1] = p('B', 0);
    b[7][7] = p('R', 0);
    return b;
}

export function newGame(): GameState {
    return {
        board: buildInitialBoard(),
        stock: [PARAMS.stoneStock, PARAMS.stoneStock],
        turn: 0,
        plies: 0,
        winner: null,
        reason: '',
    };
}

type Step = [number, number];
const ORTHO: Step[] = [[0, -1], [0, 1], [-1, 0], [1, 0]];
const DIAG: Step[] = [[-1, -1], [1, -1], [-1, 1], [1, 1]];
const ALL8: Step[] = [...ORTHO, ...DIAG];

/** Directions are written for owner 0 (forward = -y); flipped for owner 1. */
function stepsFor(piece: Piece): { steps: Step[]; slide: boolean }[] {
    const f = piece.owner === 0 ? 1 : -1; // multiply dy
    const fwd = (dx: number, dy: number): Step => [dx, dy * f];
    const goldSteps: Step[] = [fwd(0, -1), fwd(-1, -1), fwd(1, -1), fwd(-1, 0), fwd(1, 0), fwd(0, 1)];
    if (piece.promoted) {
        if (piece.t === 'R') return [{ steps: ORTHO, slide: true }, { steps: DIAG, slide: false }];
        if (piece.t === 'B') return [{ steps: DIAG, slide: true }, { steps: ORTHO, slide: false }];
        return [{ steps: goldSteps, slide: false }];
    }
    switch (piece.t) {
        case 'K': return [{ steps: ALL8, slide: false }];
        case 'R': return [{ steps: ORTHO, slide: true }];
        case 'B': return [{ steps: DIAG, slide: true }];
        case 'G': return [{ steps: goldSteps, slide: false }];
        case 'S': return [{ steps: [fwd(0, -1), fwd(-1, -1), fwd(1, -1), fwd(-1, 1), fwd(1, 1)], slide: false }];
        case 'N': return [{ steps: [fwd(-1, -2), fwd(1, -2)], slide: false }];
        case 'L': return [{ steps: [fwd(0, -1)], slide: true }];
        case 'P': return [{ steps: [fwd(0, -1)], slide: false }];
        case 'O': return [];
    }
}

export function inPromoteZone(owner: Owner, y: number): boolean {
    return owner === 0 ? y < PARAMS.promoteZone : y >= N - PARAMS.promoteZone;
}

function canPromote(piece: Piece): boolean {
    return !piece.promoted && piece.t !== 'K' && piece.t !== 'G' && piece.t !== 'O';
}

/** The piece would have no legal move on row ty (pawn/lance last row, knight last two rows). */
function stuckAt(piece: Piece, ty: number): boolean {
    const last = piece.owner === 0 ? 0 : N - 1;
    const second = piece.owner === 0 ? 1 : N - 2;
    if (piece.promoted) return false;
    if (piece.t === 'P' || piece.t === 'L') return ty === last;
    if (piece.t === 'N') return ty === last || ty === second;
    return false;
}

export function movesOf(board: Board, x: number, y: number): Move[] {
    const piece = board[y][x];
    if (!piece) return [];
    const out: Move[] = [];
    for (const { steps, slide } of stepsFor(piece)) {
        for (const [dx, dy] of steps) {
            let tx = x + dx;
            let ty = y + dy;
            while (inBoard(tx, ty) && board[ty][tx] === null) {
                const zone = inPromoteZone(piece.owner, ty) || inPromoteZone(piece.owner, y);
                const mayPromote = canPromote(piece) && zone;
                const mustPromote = mayPromote && stuckAt(piece, ty);
                if (!mustPromote) out.push({ fx: x, fy: y, tx, ty, promote: false });
                if (mayPromote) out.push({ fx: x, fy: y, tx, ty, promote: true });
                if (!slide) break;
                tx += dx;
                ty += dy;
            }
        }
    }
    return out;
}

/** Empty cells where `owner` may place a stone: it must flip at least one piece. */
export function dropsOf(board: Board, owner: Owner): Move[] {
    const out: Move[] = [];
    for (let y = 0; y < N; y++) {
        for (let x = 0; x < N; x++) {
            if (board[y][x] !== null) continue;
            const trial = board.map((row) => row.slice());
            trial[y][x] = { t: 'O', promoted: false, owner };
            if (flipsAt(trial, x, y, owner).length > 0) {
                out.push({ fx: -1, fy: -1, tx: x, ty: y, promote: false, drop: true });
            }
        }
    }
    return out;
}

export function allMoves(board: Board, owner: Owner, stock = 0): Move[] {
    const out: Move[] = [];
    for (let y = 0; y < N; y++) {
        for (let x = 0; x < N; x++) {
            if (board[y][x]?.owner === owner) out.push(...movesOf(board, x, y));
        }
    }
    if (stock > 0) out.push(...dropsOf(board, owner));
    return out;
}

/** Cells that would flip if `owner` has a piece at (x,y) now. */
export function flipsAt(board: Board, x: number, y: number, owner: Owner): [number, number][] {
    const flips: [number, number][] = [];
    for (const [dx, dy] of ALL8) {
        const line: [number, number][] = [];
        let cx = x + dx;
        let cy = y + dy;
        while (inBoard(cx, cy) && board[cy][cx] && board[cy][cx]!.owner !== owner) {
            line.push([cx, cy]);
            cx += dx;
            cy += dy;
        }
        if (line.length > 0 && inBoard(cx, cy) && board[cy][cx]?.owner === owner) flips.push(...line);
    }
    return flips;
}

export function countPieces(board: Board, owner: Owner): number {
    return board.flat().filter((p) => p?.owner === owner).length;
}

/** Returns a new state after applying the move (pure). */
export function applyMove(state: GameState, m: Move): GameState {
    const board = state.board.map((row) => row.slice());
    const stock: [number, number] = [state.stock[0], state.stock[1]];
    let piece: Piece;
    if (m.drop) {
        piece = { t: 'O', promoted: false, owner: state.turn };
        stock[state.turn] -= 1;
    } else {
        piece = { ...board[m.fy][m.fx]! };
        board[m.fy][m.fx] = null;
        if (m.promote) piece.promoted = true;
    }
    board[m.ty][m.tx] = piece;
    let kingFlipped = false;
    for (const [fx, fy] of flipsAt(board, m.tx, m.ty, piece.owner)) {
        const target = board[fy][fx]!;
        if (target.t === 'K') kingFlipped = true;
        board[fy][fx] = { ...target, owner: piece.owner };
    }
    const next: GameState = {
        board,
        stock,
        turn: piece.owner === 0 ? 1 : 0,
        plies: state.plies + 1,
        winner: null,
        reason: '',
    };
    if (kingFlipped) {
        next.winner = piece.owner;
        next.reason = '王を寝返らせた';
    } else if (next.plies >= PARAMS.moveLimit) {
        const a = countPieces(board, 0);
        const b = countPieces(board, 1);
        next.winner = a === b ? 'draw' : a > b ? 0 : 1;
        next.reason = `手数制限 (${a} 対 ${b})`;
    } else if (allMoves(board, next.turn, stock[next.turn]).length === 0) {
        next.winner = piece.owner;
        next.reason = '相手に動かせる駒がない';
    }
    return next;
}

/** Greedy 1-ply CPU. `rand` is injected (0..1). */
export function chooseCpuMove(state: GameState, rand: () => number): Move | null {
    const moves = allMoves(state.board, state.turn, state.stock[state.turn]);
    if (moves.length === 0) return null;
    let best: Move | null = null;
    let bestScore = -Infinity;
    for (const m of moves) {
        const after = applyMove(state, m);
        let score = 0;
        // A placed stone adds one piece that is not a flip.
        const flips = countPieces(after.board, state.turn) - countPieces(state.board, state.turn) - (m.drop ? 1 : 0);
        score += flips * PARAMS.cpuFlipScore;
        if (m.promote) score += PARAMS.cpuPromoteScore;
        if (after.winner === state.turn) score += PARAMS.cpuKingFlipScore;
        score *= 1 + (rand() * 2 - 1) * PARAMS.cpuJitter;
        score += rand(); // break ties randomly
        if (score > bestScore) {
            bestScore = score;
            best = m;
        }
    }
    return best;
}
