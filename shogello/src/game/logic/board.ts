import { BOARD_SIZE } from '../params';

/** 0 = the player (bottom, moves toward y = 0), 1 = the CPU (top, moves toward y = 8). */
export type Owner = 0 | 1;

/** K king, R rook, B bishop, G gold, S silver, N knight, L lance, P pawn, O Othello stone. */
export type Kind = 'K' | 'R' | 'B' | 'G' | 'S' | 'N' | 'L' | 'P' | 'O';

export interface Piece {
    kind: Kind;
    promoted: boolean;
    owner: Owner;
}

export interface Cell {
    x: number;
    y: number;
}

/** board[y][x]; null is an empty cell. */
export type Board = (Piece | null)[][];

export const opponent = (owner: Owner): Owner => (owner === 0 ? 1 : 0);

export const inBoard = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < BOARD_SIZE && y < BOARD_SIZE;

const BACK_RANK: Kind[] = ['L', 'N', 'S', 'G', 'K', 'G', 'S', 'N', 'L'];

const piece = (kind: Kind, owner: Owner): Piece => ({ kind, promoted: false, owner });

/** The standard shogi opening (20 pieces a side); the CPU's side is the player's rotated 180 degrees. */
export function createBoard(): Board {
    const board: Board = Array.from({ length: BOARD_SIZE }, () => Array<Piece | null>(BOARD_SIZE).fill(null));
    for (let x = 0; x < BOARD_SIZE; x++) {
        board[0][x] = piece(BACK_RANK[x], 1);
        board[2][x] = piece('P', 1);
        board[8][x] = piece(BACK_RANK[x], 0);
        board[6][x] = piece('P', 0);
    }
    board[1][1] = piece('R', 1);
    board[1][7] = piece('B', 1);
    board[7][1] = piece('B', 0);
    board[7][7] = piece('R', 0);
    return board;
}

export const cloneBoard = (board: Board): Board => board.map((row) => row.slice());

/** Pieces of `owner` on the board, stones included. */
export function countPieces(board: Board, owner: Owner): number {
    let n = 0;
    for (const row of board) for (const p of row) if (p?.owner === owner) n++;
    return n;
}
