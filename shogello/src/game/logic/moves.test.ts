import { describe, expect, it } from 'vitest';
import { type Board, createBoard, type Owner } from './board';
import { boardFrom, rowsWith } from './fixtures';
import { allMoves, dropsOf, flippedBy, inPromotionZone, type Move, movesOf, sameMove } from './moves';

const key = (m: Move) => `${m.to.x},${m.to.y}${m.promote ? '+' : ''}`;
const dests = (board: Board, x: number, y: number) => movesOf(board, x, y).map(key).sort();
const sorted = (cells: string[]) => [...cells].sort();

/** A lone piece of `kind` (upper case = player, lower case = CPU) at (x, y) on an empty board. */
const lone = (ch: string, x: number, y: number) => boardFrom(rowsWith({ [`${x},${y}`]: ch }));

describe('initial position', () => {
    it('offers no capture to either side', () => {
        const board = createBoard();
        for (const owner of [0, 1] as const) {
            expect(allMoves(board, owner, 10).filter((m) => board[m.to.y][m.to.x] !== null)).toEqual([]);
        }
    });

    it('gives each side 30 legal moves and no stone placement', () => {
        const board = createBoard();
        expect(allMoves(board, 0, 10)).toHaveLength(30);
        expect(allMoves(board, 1, 10)).toHaveLength(30);
        expect(dropsOf(board, 0)).toHaveLength(0);
        expect(dropsOf(board, 1)).toHaveLength(0);
    });

    it('splits the 30 player moves into pawn 9, lance 2, silver 4, gold 6, king 3, rook 6, bishop 0, knight 0', () => {
        const board = createBoard();
        const count = (kind: string) =>
            allMoves(board, 0, 0).filter((m) => board[m.from!.y][m.from!.x]!.kind === kind).length;
        expect([count('P'), count('L'), count('S'), count('G'), count('K'), count('R'), count('B'), count('N')]).toEqual([
            9, 2, 4, 6, 3, 6, 0, 0,
        ]);
    });

    it('leaves out stone placements when no stone is left', () => {
        const b = boardFrom(rowsWith({ '4,4': 'R', '4,3': 'p', '4,1': 'K' }));
        expect(allMoves(b, 0, 0).some((m) => m.from === null)).toBe(false);
        expect(allMoves(b, 0, 1).some((m) => m.from === null)).toBe(true);
    });
});

describe('movement of a lone piece in the middle (4,4)', () => {
    it('lets a pawn step one cell forward only, toward y=0 for the player and y=8 for the CPU', () => {
        expect(dests(lone('P', 4, 4), 4, 4)).toEqual(['4,3']);
        expect(dests(lone('p', 4, 4), 4, 4)).toEqual(['4,5']);
    });

    it('lets a lance slide forward to the edge', () => {
        // Cells inside the promotion zone come with a promoting twin; the last row only promoting.
        expect(dests(lone('L', 4, 4), 4, 4)).toEqual(['4,0+', '4,1', '4,1+', '4,2', '4,2+', '4,3']);
        expect(dests(lone('l', 4, 4), 4, 4)).toEqual(['4,5', '4,6', '4,6+', '4,7', '4,7+', '4,8+']);
    });

    it('lets a knight jump two forward and one sideways', () => {
        // Row 2 (row 6 for the CPU) is inside the promotion zone, so each jump also comes as a promoting move.
        expect(dests(lone('N', 4, 4), 4, 4)).toEqual(['3,2', '3,2+', '5,2', '5,2+']);
        expect(dests(lone('n', 4, 4), 4, 4)).toEqual(['3,6', '3,6+', '5,6', '5,6+']);
    });

    it('lets a silver go forward, forward-diagonal and back-diagonal', () => {
        expect(dests(lone('S', 4, 4), 4, 4)).toEqual(['3,3', '3,5', '4,3', '5,3', '5,5']);
        expect(dests(lone('s', 4, 4), 4, 4)).toEqual(['3,3', '3,5', '4,5', '5,3', '5,5']);
    });

    it('lets a gold go forward, forward-diagonal, sideways and back', () => {
        expect(dests(lone('G', 4, 4), 4, 4)).toEqual(['3,3', '3,4', '4,3', '4,5', '5,3', '5,4']);
        expect(dests(lone('g', 4, 4), 4, 4)).toEqual(['3,4', '3,5', '4,3', '4,5', '5,4', '5,5']);
    });

    it('lets a king step to all 8 neighbours', () => {
        expect(dests(lone('K', 4, 4), 4, 4)).toHaveLength(8);
    });

    it('lets a rook slide along 4 lines (16 cells) and a bishop along 4 diagonals (16 cells)', () => {
        const plain = (b: Board) => movesOf(b, 4, 4).filter((m) => !m.promote);
        expect(plain(lone('R', 4, 4))).toHaveLength(16);
        expect(plain(lone('B', 4, 4))).toHaveLength(16);
    });

    it('lets a dragon (promoted rook) move 16 + 4 diagonal steps and a horse (promoted bishop) 16 + 4 straight steps', () => {
        const dragon = lone('R', 4, 4);
        dragon[4][4]!.promoted = true;
        const horse = lone('B', 4, 4);
        horse[4][4]!.promoted = true;
        expect(movesOf(dragon, 4, 4)).toHaveLength(20);
        expect(dests(dragon, 4, 4)).toContain('3,3');
        expect(movesOf(horse, 4, 4)).toHaveLength(20);
        expect(dests(horse, 4, 4)).toContain('4,3');
    });

    it('moves a promoted silver, knight, lance and pawn like a gold, turned around for the CPU', () => {
        for (const ch of ['S', 'N', 'L', 'P']) {
            const b = lone(ch, 4, 4);
            b[4][4]!.promoted = true;
            expect(dests(b, 4, 4)).toEqual(['3,3', '3,4', '4,3', '4,5', '5,3', '5,4']);
            const c = lone(ch.toLowerCase(), 4, 4);
            c[4][4]!.promoted = true;
            expect(dests(c, 4, 4)).toEqual(['3,4', '3,5', '4,3', '4,5', '5,4', '5,5']);
        }
    });

    it('gives a stone and an empty cell no moves', () => {
        expect(movesOf(lone('O', 4, 4), 4, 4)).toEqual([]);
        expect(movesOf(lone('K', 4, 4), 0, 0)).toEqual([]);
    });
});

describe('blocking and edges', () => {
    it('moves onto an enemy piece, stone or king, but never onto an own piece or stone', () => {
        for (const enemy of ['p', 'o', 'k']) {
            expect(dests(boardFrom(rowsWith({ '4,4': 'K', '4,3': enemy })), 4, 4)).toContain('4,3');
        }
        for (const own of ['G', 'O']) {
            expect(movesOf(boardFrom(rowsWith({ '4,4': 'P', '4,3': own })), 4, 4)).toEqual([]);
        }
    });

    it('lets the CPU move onto a player piece and not onto its own', () => {
        expect(dests(boardFrom(rowsWith({ '4,4': 'p', '4,5': 'G' })), 4, 4)).toEqual(['4,5']);
        expect(movesOf(boardFrom(rowsWith({ '4,4': 'p', '4,5': 'g' })), 4, 4)).toEqual([]);
    });

    it('lets a sliding piece reach a first enemy but nothing beyond it, and stop before a first own piece', () => {
        const b = boardFrom(rowsWith({ '4,4': 'R', '4,2': 'p', '4,1': 'p', '6,4': 'G' }));
        expect(dests(b, 4, 4)).toEqual(
            sorted(['4,2', '4,2+', '4,3', '4,5', '4,6', '4,7', '4,8', '3,4', '2,4', '1,4', '0,4', '5,4']),
        );
    });

    it('lets a knight capture only where it lands', () => {
        const b = boardFrom(rowsWith({ '4,4': 'N', '4,3': 'p', '3,2': 'p', '5,2': 'G' }));
        expect(dests(b, 4, 4)).toEqual(['3,2', '3,2+']);
    });

    it('keeps forced and optional promotion on a capturing move', () => {
        expect(dests(boardFrom(rowsWith({ '4,1': 'P', '4,0': 'k' })), 4, 1)).toEqual(['4,0+']);
        expect(dests(boardFrom(rowsWith({ '4,3': 'P', '4,2': 'p' })), 4, 3)).toEqual(['4,2', '4,2+']);
    });

    it('lets a knight jump over a piece standing in front of it', () => {
        const b = boardFrom(rowsWith({ '4,4': 'N', '4,3': 'p', '3,3': 'p' }));
        expect(dests(b, 4, 4)).toEqual(['3,2', '3,2+', '5,2', '5,2+']);
    });

    it('keeps pieces on the board: a king in the corner has 3 moves, a rook in the corner 16', () => {
        expect(movesOf(lone('K', 0, 0), 0, 0)).toHaveLength(3);
        expect(movesOf(lone('K', 8, 8), 8, 8)).toHaveLength(3);
        expect(movesOf(lone('R', 0, 0), 0, 0).filter((m) => !m.promote)).toHaveLength(16);
    });

    it('lets a knight near the edge use only the cell that is on the board', () => {
        expect(dests(lone('N', 0, 4), 0, 4)).toEqual(['1,2', '1,2+']);
        expect(dests(lone('N', 8, 4), 8, 4)).toEqual(['7,2', '7,2+']);
    });
});

describe('promotion', () => {
    it('knows the promotion zone is the enemy 3 rows: y 0-2 for the player, y 6-8 for the CPU', () => {
        expect([0, 1, 2, 3].map((y) => inPromotionZone(0, y))).toEqual([true, true, true, false]);
        expect([5, 6, 7, 8].map((y) => inPromotionZone(1, y))).toEqual([false, true, true, true]);
    });

    it('offers promote and not-promote when a silver steps into the zone', () => {
        // From (4,3) outside the zone to (4,2) inside.
        expect(dests(lone('S', 4, 3), 4, 3)).toContain('4,2');
        expect(dests(lone('S', 4, 3), 4, 3)).toContain('4,2+');
    });

    it('offers promotion when the piece starts inside the zone and moves out', () => {
        const d = dests(lone('S', 4, 2), 4, 2);
        expect(d).toContain('3,3');
        expect(d).toContain('3,3+');
    });

    it('offers no promotion when neither the start nor the end is in the zone', () => {
        expect(dests(lone('S', 4, 5), 4, 5).some((s) => s.endsWith('+'))).toBe(false);
    });

    it('offers promotion for rook, bishop, silver, knight, lance and pawn but not for king, gold, stone or a promoted piece', () => {
        for (const ch of ['R', 'B', 'S', 'N', 'L', 'P']) {
            const b = lone(ch, 4, 2);
            expect(movesOf(b, 4, 2).some((m) => m.promote)).toBe(true);
        }
        for (const ch of ['K', 'G']) {
            expect(movesOf(lone(ch, 4, 2), 4, 2).some((m) => m.promote)).toBe(false);
        }
        const done = lone('R', 4, 2);
        done[2][4]!.promoted = true;
        expect(movesOf(done, 4, 2).some((m) => m.promote)).toBe(false);
    });

    it('forces promotion for a pawn or lance reaching the last row (only the promoting move is generated)', () => {
        const pawn = dests(lone('P', 4, 1), 4, 1);
        expect(pawn).toEqual(['4,0+']);
        const lance = dests(lone('L', 4, 4), 4, 4);
        expect(lance).toEqual(['4,0+', '4,1', '4,1+', '4,2', '4,2+', '4,3']);
    });

    it('forces promotion for a knight reaching either of the last two rows', () => {
        expect(dests(lone('N', 4, 3), 4, 3)).toEqual(['3,1+', '5,1+']);
        expect(dests(lone('N', 4, 2), 4, 2)).toEqual(['3,0+', '5,0+']);
    });

    it('mirrors forced promotion for the CPU (last row is y=8, last two rows y=7 and y=8)', () => {
        expect(dests(lone('p', 4, 7), 4, 7)).toEqual(['4,8+']);
        expect(dests(lone('n', 4, 5), 4, 5)).toEqual(['3,7+', '5,7+']);
        expect(dests(lone('n', 4, 6), 4, 6)).toEqual(['3,8+', '5,8+']);
    });

    it('does not force a pawn that is one row short of the last row (row 1 is only optional)', () => {
        expect(dests(lone('P', 4, 2), 4, 2)).toEqual(['4,1', '4,1+']);
    });
});

describe('flippedBy', () => {
    const flips = (rows: Record<string, string>, x: number, y: number, owner: Owner) =>
        flippedBy(boardFrom(rowsWith(rows)), x, y, owner)
            .map((c) => `${c.x},${c.y}`)
            .sort();

    it('flips an enemy run closed by an own piece, as Othello does', () => {
        // Landing at (4,4): enemies at (4,3),(4,2) and an own piece at (4,1).
        expect(flips({ '4,3': 'p', '4,2': 'p', '4,1': 'K' }, 4, 4, 0)).toEqual(['4,2', '4,3']);
    });

    it('does not flip when the run ends at an empty cell', () => {
        expect(flips({ '4,3': 'p' }, 4, 4, 0)).toEqual([]);
        expect(flips({ '4,3': 'p', '4,1': 'K' }, 4, 4, 0)).toEqual([]);
    });

    it('does not flip when the run ends at the edge of the board', () => {
        expect(flips({ '4,1': 'p', '4,0': 'p' }, 4, 2, 0)).toEqual([]);
    });

    it('does not flip when there is no enemy piece next to the landing cell', () => {
        expect(flips({ '4,3': 'K', '4,2': 'p' }, 4, 4, 0)).toEqual([]);
    });

    it('flips in several directions at once, diagonals included', () => {
        const f = flips({ '4,3': 'p', '4,2': 'K', '5,4': 'p', '6,4': 'K', '5,5': 'p', '6,6': 'K' }, 4, 4, 0);
        expect(f).toEqual(['4,3', '5,4', '5,5']);
    });

    it('closes a run with a stone as well as with a piece', () => {
        expect(flips({ '4,3': 'p', '4,2': 'O' }, 4, 4, 0)).toEqual(['4,3']);
    });

    it('flips enemy stones too', () => {
        expect(flips({ '4,3': 'o', '4,2': 'K' }, 4, 4, 0)).toEqual(['4,3']);
    });

    it('works for the CPU as the mover', () => {
        expect(flips({ '4,5': 'P', '4,6': 'k' }, 4, 4, 1)).toEqual(['4,5']);
    });

    it('reads the run in each of the 8 directions', () => {
        const dirs: [number, number][] = [[0, -1], [0, 1], [-1, 0], [1, 0], [-1, -1], [1, -1], [-1, 1], [1, 1]];
        for (const [dx, dy] of dirs) {
            const near = `${4 + dx},${4 + dy}`;
            const far = `${4 + 2 * dx},${4 + 2 * dy}`;
            expect(flips({ [near]: 'p', [far]: 'K' }, 4, 4, 0)).toEqual([near]);
        }
    });
});

describe('dropsOf', () => {
    it('lists only empty cells where something would flip', () => {
        const b = boardFrom(rowsWith({ '4,3': 'p', '4,2': 'K' }));
        expect(dropsOf(b, 0).map(key)).toEqual(['4,4']);
    });

    it('lists no cell when no run can be closed', () => {
        const b = boardFrom(rowsWith({ '4,3': 'p' }));
        expect(dropsOf(b, 0)).toEqual([]);
    });

    it('marks each placement as a stone (no from cell) without promotion', () => {
        const b = boardFrom(rowsWith({ '4,3': 'p', '4,2': 'K' }));
        expect(dropsOf(b, 0)[0]).toEqual({ from: null, to: { x: 4, y: 4 }, promote: false });
    });

    it('is computed for the CPU with its own pieces as anchors', () => {
        const b = boardFrom(rowsWith({ '4,3': 'P', '4,2': 'k' }));
        expect(dropsOf(b, 1).map(key)).toEqual(['4,4']);
        // The player's own placement closes the run from the other side: a stone at (4,1) flips k at (4,2).
        expect(dropsOf(b, 0).map(key)).toEqual(['4,1']);
    });
});

describe('sameMove', () => {
    const move = { from: { x: 1, y: 2 }, to: { x: 1, y: 1 }, promote: false };

    it('matches the same origin, destination and promotion', () => {
        expect(sameMove(move, { ...move, from: { ...move.from }, to: { ...move.to } })).toBe(true);
        expect(sameMove(move, { ...move, promote: true })).toBe(false);
        expect(sameMove(move, { ...move, from: { x: 1, y: 3 } })).toBe(false);
        expect(sameMove(move, { ...move, to: { x: 2, y: 1 } })).toBe(false);
    });

    it('matches a stone placement only with another placement on the same cell', () => {
        const drop = { from: null, to: { x: 4, y: 4 }, promote: false };
        expect(sameMove(drop, { from: null, to: { x: 4, y: 4 }, promote: false })).toBe(true);
        expect(sameMove(drop, { ...move, to: drop.to })).toBe(false);
        expect(sameMove({ ...move, from: drop.from }, drop)).toBe(false);
    });
});
