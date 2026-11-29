import { describe, expect, it } from 'vitest';
import { cloneBoard, countPieces, createBoard, inBoard, opponent } from './board';

describe('createBoard', () => {
    const board = createBoard();

    it('gives each side 20 pieces', () => {
        expect(countPieces(board, 0)).toBe(20);
        expect(countPieces(board, 1)).toBe(20);
    });

    it('puts the kings at (4,8) for the player and (4,0) for the CPU', () => {
        expect(board[8][4]).toEqual({ kind: 'K', promoted: false, owner: 0 });
        expect(board[0][4]).toEqual({ kind: 'K', promoted: false, owner: 1 });
    });

    it('puts the player rook at (7,7) and bishop at (1,7), mirrored for the CPU', () => {
        expect(board[7][7]?.kind).toBe('R');
        expect(board[7][1]?.kind).toBe('B');
        expect(board[1][1]?.kind).toBe('R');
        expect(board[1][7]?.kind).toBe('B');
        expect(board[7][7]?.owner).toBe(0);
        expect(board[1][1]?.owner).toBe(1);
    });

    it('lays the back rank as lance, knight, silver, gold, king, gold, silver, knight, lance', () => {
        const kinds = (y: number) => board[y].map((p) => p?.kind).join('');
        expect(kinds(8)).toBe('LNSGKGSNL');
        expect(kinds(0)).toBe('LNSGKGSNL');
    });

    it('fills the pawn rows y=6 (player) and y=2 (CPU) with nine pawns each', () => {
        for (let x = 0; x < 9; x++) {
            expect(board[6][x]).toEqual({ kind: 'P', promoted: false, owner: 0 });
            expect(board[2][x]).toEqual({ kind: 'P', promoted: false, owner: 1 });
        }
    });

    it('leaves rows 3 to 5 empty and holds no stones or promoted pieces', () => {
        for (let y = 3; y <= 5; y++) expect(board[y].every((p) => p === null)).toBe(true);
        expect(board.flat().some((p) => p?.kind === 'O' || p?.promoted)).toBe(false);
    });
});

describe('helpers', () => {
    it('cloneBoard copies rows so changing the copy leaves the original alone', () => {
        const a = createBoard();
        const b = cloneBoard(a);
        b[4][4] = { kind: 'O', promoted: false, owner: 0 };
        expect(a[4][4]).toBeNull();
    });

    it('opponent flips the owner', () => {
        expect(opponent(0)).toBe(1);
        expect(opponent(1)).toBe(0);
    });

    it('inBoard accepts 0..8 and rejects -1 and 9 on both axes', () => {
        expect(inBoard(0, 0)).toBe(true);
        expect(inBoard(8, 8)).toBe(true);
        expect(inBoard(-1, 0)).toBe(false);
        expect(inBoard(0, -1)).toBe(false);
        expect(inBoard(9, 0)).toBe(false);
        expect(inBoard(0, 9)).toBe(false);
    });
});
