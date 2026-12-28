import { describe, expect, it } from 'vitest';
import { MOVES } from '../params';
import { RAINBOW, findMatches, findMove, hasMove, swapPartners, type Kind, type Pos } from './board';
import { Round } from './round';
import { STAGES } from './stages';
import { controlled, pos, setBoard, stamp, uniqueBoard } from './testing';

/** A Round whose board is replaced by `rows` (all stones normal); refill colours come from the returned handle. */
function roundWith(rows = uniqueBoard(8, 8)) {
    const ctl = controlled(3);
    const round = new Round(ctl.rng);
    setBoard(round.board, rows);
    return { round, ctl };
}

const setKind = (round: Round, kind: Kind, r: number, c: number) => {
    round.kinds[r][c] = kind;
};

/** Row 7 holds 9 9 . 9 and a 9 above the gap: swapping (6,2) with (7,2) makes a run of 4 in row 7. */
const four = () => stamp(uniqueBoard(8, 8), 9, [[7, 0], [7, 1], [7, 3], [6, 2]]);

describe('Round: starting a play', () => {
    it('starts with no special stone anywhere', () => {
        const round = new Round(controlled(5).rng);
        expect(round.kinds).toHaveLength(8);
        expect(round.kinds.every((row) => row.length === 8 && row.every((k) => k === 'normal'))).toBe(true);
        expect(round.board.flat().every((v) => v !== null && v >= 0)).toBe(true);
    });
});

describe('Round.swap leaving a special stone (docs/spec/special-gems.md)', () => {
    it('a run of 4 leaves a column line stone at the swapped cell: 60 points, 3 stones vanish, 4 count', () => {
        const { round, ctl } = roundWith(four());
        ctl.next(0, 0.2, 0.4); // refills for (0,0), (0,1), (0,3)
        const out = round.swap(pos(6, 2), pos(7, 2));
        expect(out.accepted).toBe(true);
        if (!out.accepted) return;
        const step = out.steps[0];
        expect(step.spawned).toEqual([{ r: 7, c: 2, color: 9, kind: 'lineCol' }]);
        expect(step.cleared).toEqual([pos(7, 0), pos(7, 1), pos(7, 3)]);
        expect(step.count).toBe(4);
        expect(step.gain).toBe(60);
        expect(round.score).toBe(60);
        // The stone stays on the board with its kind; the cleared cells were refilled.
        expect(round.board[7][2]).toBe(9);
        expect(round.kinds[7][2]).toBe('lineCol');
        expect(round.kinds.flat().filter((k) => k !== 'normal')).toHaveLength(1);
        expect(ctl.pending()).toBe(0); // only the three refills drew random numbers
    });

    it('a run of 5 leaves a colour stone that has no colour', () => {
        const rows = stamp(uniqueBoard(8, 8), 9, [[7, 0], [7, 1], [7, 3], [7, 4], [6, 2]]);
        const { round, ctl } = roundWith(rows);
        ctl.next(0, 0.2, 0.4, 0.6);
        const out = round.swap(pos(6, 2), pos(7, 2));
        expect(out.accepted && out.steps[0].count).toBe(5);
        expect(round.score).toBe(90);
        expect(round.board[7][2]).toBe(RAINBOW);
        expect(round.kinds[7][2]).toBe('rainbow');
    });

    it('a special stone falls with its kind when stones below it are cleared', () => {
        const rows = stamp(uniqueBoard(8, 8), 9, [[7, 0], [7, 1], [6, 2]]);
        const { round, ctl } = roundWith(rows);
        setKind(round, 'bomb', 4, 0);
        const stoneAbove = round.board[4][0];
        ctl.next(0, 0.2, 0.4);
        round.swap(pos(6, 2), pos(7, 2));
        expect(round.board[5][0]).toBe(stoneAbove);
        expect(round.kinds[5][0]).toBe('bomb');
        expect(round.kinds[4][0]).toBe('normal');
    });

    it('refills with normal stones only', () => {
        const { round, ctl } = roundWith(four());
        ctl.next(0, 0.2, 0.4);
        const out = round.swap(pos(6, 2), pos(7, 2));
        for (const a of out.accepted ? out.steps.flatMap((s) => s.added) : []) {
            expect(round.kinds[a.r][a.c]).toBe('normal');
            expect(a.color).toBeGreaterThanOrEqual(0);
        }
    });
});

describe('Round.swap setting off special stones', () => {
    it('a column line stone in a row of 3 clears its column: 10 stones, 240 points, no extra chain step', () => {
        const rows = stamp(uniqueBoard(8, 8), 9, [[3, 3], [2, 4], [2, 5]]);
        const { round, ctl } = roundWith(rows);
        setKind(round, 'lineCol', 3, 3);
        // Column 3 is refilled whole (8 draws: 0 1 0 1 ...), then (0,4) and (0,5).
        ctl.next(0, 0.2, 0, 0.2, 0, 0.2, 0, 0.2, 0.4, 0.6);
        const out = round.swap(pos(3, 3), pos(2, 3));
        expect(out.accepted).toBe(true);
        if (!out.accepted) return;
        expect(out.steps).toHaveLength(1);
        expect(out.steps[0].count).toBe(10);
        expect(out.steps[0].spawned).toEqual([]);
        expect(out.steps[0].gain).toBe(240);
        expect(round.score).toBe(240);
        expect(round.kinds.flat().every((k) => k === 'normal')).toBe(true);
        expect(ctl.pending()).toBe(0);
    });

    it('a cross stone in a row of 3 clears its row and its column: 15 stones, 390 points', () => {
        const rows = stamp(uniqueBoard(8, 8), 9, [[3, 3], [2, 4], [2, 5]]);
        const { round } = roundWith(rows);
        setKind(round, 'cross', 3, 3);
        const out = round.swap(pos(3, 3), pos(2, 3));
        expect(out.accepted).toBe(true);
        if (!out.accepted) return;
        expect(out.steps[0].count).toBe(15);
        expect(out.steps[0].gain).toBe(390);
        expect(out.steps[0].spawned).toEqual([]);
        expect(out.steps[0].cleared.filter((p) => p.r === 2)).toHaveLength(8);
        expect(out.steps[0].cleared.filter((p) => p.c === 3)).toHaveLength(8);
    });

    it('a colour stone swapped with a cross stone colour sweeps it, and the cross clears its row and column', () => {
        const rows = uniqueBoard(8, 8);
        rows[4][4] = RAINBOW;
        rows[4][5] = 2;
        rows[0][0] = 2;
        const { round } = roundWith(rows);
        setKind(round, 'rainbow', 4, 4);
        setKind(round, 'cross', 0, 0);
        const out = round.swap(pos(4, 4), pos(4, 5));
        expect(out.accepted).toBe(true);
        if (!out.accepted) return;
        const step = out.steps[0];
        // The colour stone and the two colour-2 stones, then the cross at (0,0) clears row 0 and column 0.
        expect(step.count).toBe(17);
        expect(step.gain).toBe(450);
        expect(step.cleared.filter((p) => p.r === 0)).toHaveLength(8);
        expect(step.cleared.filter((p) => p.c === 0)).toHaveLength(8);
        expect(step.cleared).toContainEqual(pos(4, 4));
        expect(step.cleared).toContainEqual(pos(4, 5));
    });

    it('a special stone made in a chain lap goes off like any other', () => {
        // Step 1 clears 4 and leaves a line stone; its refills line up a 3-run with the line stone inside.
        const rows = stamp(uniqueBoard(8, 8), 9, [[7, 0], [7, 1], [7, 3], [6, 2]]);
        const { round, ctl } = roundWith(rows);
        ctl.next(0, 0.2, 0.4);
        const first = round.swap(pos(6, 2), pos(7, 2));
        expect(first.accepted && first.steps).toHaveLength(1);
        expect(round.kinds[7][2]).toBe('lineCol');
        // Now make a 3-run through the line stone: (7,2) joins (7,3), (7,4) once a 9 sits next to it.
        stamp(round.board, 9, [[7, 3], [7, 4], [6, 5]]);
        ctl.next(...Array.from({ length: 9 }, (_, i) => (i % 2 ? 0.2 : 0)));
        const second = round.swap(pos(6, 5), pos(7, 5));
        expect(second.accepted).toBe(true);
        if (!second.accepted) return;
        // Row 7: (7,2),(7,3),(7,4),(7,5) are 9 -> a run of 4 including the line stone, which sets off column 2.
        expect(second.steps[0].cleared.filter((p) => p.c === 2)).toHaveLength(8);
    });

    it('a colour stone caught in a line blast sweeps a colour in the same step: 10 stones, 240 points, one step', () => {
        // Row 2 gets a run of 3 with a row line stone; its row blast catches a colour stone and sweeps colour 2.
        const rows = stamp(uniqueBoard(8, 8), 9, [[2, 1], [2, 2], [3, 0]]);
        stamp(rows, 2, [[0, 0], [7, 7]]);
        rows[2][6] = RAINBOW;
        const { round, ctl } = roundWith(rows);
        setKind(round, 'lineRow', 3, 0); // moves into the run with the swap
        setKind(round, 'rainbow', 2, 6);
        // 0 picks colour 2 (the lowest colour on the board); the 10 refills fill row 0 (and col 0 / col 7) alternately,
        // so the refill makes no match and the chain stops after one step.
        ctl.next(0, ...[0, 0, 1, 0, 1, 0, 1, 0, 1, 1].map(colour));
        const out = round.swap(pos(3, 0), pos(2, 0));
        expect(out.accepted).toBe(true);
        if (!out.accepted) return;
        expect(out.steps).toHaveLength(1);
        expect(out.steps[0].count).toBe(10); // row 2 (8, the colour stone among them) + the two colour-2 stones
        expect(out.steps[0].gain).toBe(240);
        expect(out.steps[0].cleared).toContainEqual(pos(0, 0));
        expect(out.steps[0].cleared).toContainEqual(pos(7, 7));
        expect(round.score).toBe(240);
        expect(ctl.pending()).toBe(0);
    });

    it('a colour stone swapped with a neighbour clears that colour; it needs no match and costs a move', () => {
        const rows = uniqueBoard(8, 8);
        const { round, ctl } = roundWith(rows);
        round.board[3][3] = RAINBOW;
        setKind(round, 'rainbow', 3, 3);
        ctl.next(0, 0.2);
        const out = round.swap(pos(3, 3), pos(3, 4));
        expect(out.accepted).toBe(true);
        if (!out.accepted) return;
        expect(round.moves).toBe(MOVES - 1);
        expect(out.steps[0].count).toBe(2); // the only stone of its colour, and the colour stone
        expect(out.steps[0].gain).toBe(20);
        expect(out.steps[0].cleared).toEqual([pos(3, 3), pos(3, 4)]);
    });

    it('a colour stone is refused like any swap when no moves are left', () => {
        const { round } = roundWith();
        round.board[3][3] = RAINBOW;
        setKind(round, 'rainbow', 3, 3);
        round.moves = 0;
        expect(round.swap(pos(3, 3), pos(3, 4))).toEqual({ accepted: false });
        expect(round.board[3][3]).toBe(RAINBOW);
    });

    it('a colour stone swapped with a non-neighbour is refused and nothing changes', () => {
        const { round } = roundWith();
        round.board[3][3] = RAINBOW;
        setKind(round, 'rainbow', 3, 3);
        const before = JSON.stringify([round.board, round.kinds]);
        expect(round.swap(pos(3, 3), pos(4, 4))).toEqual({ accepted: false });
        expect(JSON.stringify([round.board, round.kinds])).toBe(before);
        expect(round.moves).toBe(MOVES);
    });

    it('a refused ordinary swap still gives the stones and kinds back as they were', () => {
        const { round } = roundWith();
        setKind(round, 'bomb', 0, 0);
        const before = JSON.stringify([round.board, round.kinds]);
        expect(round.swap(pos(0, 0), pos(0, 1))).toEqual({ accepted: false });
        expect(JSON.stringify([round.board, round.kinds])).toBe(before);
        expect(round.moves).toBe(MOVES);
    });

    it('a swapped special stone keeps its kind in its new cell', () => {
        const rows = stamp(uniqueBoard(8, 8), 9, [[7, 0], [7, 1], [6, 2]]);
        const { round, ctl } = roundWith(rows);
        setKind(round, 'lineRow', 6, 2); // the line stone is the one moved into the run
        ctl.next(...Array.from({ length: 12 }, (_, i) => (i % 2 ? 0.2 : 0)));
        const out = round.swap(pos(6, 2), pos(7, 2));
        expect(out.accepted).toBe(true);
        // The line stone is at (7,2) in the run of 3: it clears row 7.
        expect(out.accepted && out.steps[0].cleared.filter((p) => p.r === 7)).toHaveLength(8);
    });
});

/** An rng value that picks colour `k` of the six (`floor(rng × 6)` = k). */
const colour = (k: number) => (k + 0.5) / 6;

describe('Round: points of whole clears worked out by hand (docs/spec/special-gems.md "テスト観点")', () => {
    it('a line stone that reaches a bomb in the same clear: 16 stones, (160 + 260) = 420 points in one step', () => {
        const rows = stamp(uniqueBoard(8, 8), 9, [[3, 3], [2, 4], [2, 5]]);
        const { round, ctl } = roundWith(rows);
        setKind(round, 'lineCol', 3, 3);
        setKind(round, 'bomb', 6, 3);
        // Refills, column by column: column 2 (3 cells), column 3 (8), column 4 (4), column 5 (1). Alternating colours
        // keep the refilled stones from lining up.
        ctl.next(
            ...[0, 1, 0, 2, 3, 2, 3, 2, 3, 2, 3, 4, 5, 4, 5, 0].map(colour),
        );
        const out = round.swap(pos(3, 3), pos(2, 3));
        expect(out.accepted).toBe(true);
        if (!out.accepted) return;
        expect(out.steps).toHaveLength(1);
        expect(out.steps[0].count).toBe(16);
        expect(out.steps[0].gain).toBe(420);
        expect(round.score).toBe(420);
        expect(ctl.pending()).toBe(0);
    });

    it('a colour stone swapped with a line stone: 9 stones, (90 + 120) = 210 points in one step', () => {
        const { round, ctl } = roundWith();
        round.board[4][4] = RAINBOW;
        setKind(round, 'rainbow', 4, 4);
        round.board[4][5] = 2; // the only stone of colour 2
        setKind(round, 'lineCol', 4, 5);
        ctl.next(...[2, 3, 2, 3, 2, 3, 2, 3, 0].map(colour)); // column 4 (8 cells), then (0,5)
        const out = round.swap(pos(4, 4), pos(4, 5));
        expect(out.accepted).toBe(true);
        if (!out.accepted) return;
        expect(out.steps).toHaveLength(1);
        expect(out.steps[0].count).toBe(9);
        expect(out.steps[0].gain).toBe(210);
        expect(round.score).toBe(210);
    });

    it('a 4 made by a refill in the second lap leaves a line stone and is worth 4 stones x chain 2: 120', () => {
        const rows = stamp(uniqueBoard(8, 8), 9, [[7, 0], [7, 1], [6, 2]]);
        rows[0][3] = 0; // with the refills (0,0)..(0,2) of colour 0 it makes a run of 4 in row 0
        const { round, ctl } = roundWith(rows);
        ctl.next(...[0, 0, 0, 1, 2, 3].map(colour)); // lap 1: (0,0) (0,1) (0,2); lap 2: (0,0) (0,2) (0,3)
        const out = round.swap(pos(6, 2), pos(7, 2));
        expect(out.accepted).toBe(true);
        if (!out.accepted) return;
        expect(out.steps.map((s) => [s.chain, s.count, s.gain])).toEqual([
            [1, 3, 30],
            [2, 4, 120],
        ]);
        expect(out.steps[1].spawned).toEqual([{ r: 0, c: 1, color: 0, kind: 'lineCol' }]);
        expect(round.kinds[0][1]).toBe('lineCol');
        expect(round.score).toBe(150);
        expect(ctl.pending()).toBe(0);
    });
});

/** The cells `pred` picks on an 8 x 8 board, in board order. */
const cellsWhere = (pred: (r: number, c: number) => boolean): Pos[] => {
    const out: Pos[] = [];
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) if (pred(r, c)) out.push(pos(r, c));
    return out;
};
const keysOf = (list: Pos[]) => list.map((p) => p.r * 8 + p.c).sort((x, y) => x - y);

/** A refill colour value per empty cell, column by column, top to bottom, that lines no three up. */
const refillValues = (cleared: Pos[]): number[] => {
    const counts = new Array(8).fill(0);
    for (const p of cleared) counts[p.c]++;
    const values: number[] = [];
    for (let c = 0; c < 8; c++) {
        for (let r = 0; r < counts[c]; r++) values.push(colour((r * 2 + c) % 6));
    }
    return values;
};

describe('Round: special stone combos (docs/spec/special-gems.md "組み合わせ")', () => {
    it('a line + line swap with no match is accepted, costs a move and clears row 3 and column 4: 15 stones, 390', () => {
        const { round, ctl } = roundWith();
        setKind(round, 'lineRow', 3, 3);
        setKind(round, 'lineCol', 3, 4);
        const want = cellsWhere((r, c) => r === 3 || c === 4);
        ctl.next(...refillValues(want));
        const out = round.swap(pos(3, 3), pos(3, 4));
        expect(out.accepted).toBe(true);
        if (!out.accepted) return;
        expect(out.steps).toHaveLength(1);
        expect(out.steps[0].count).toBe(15);
        expect(out.steps[0].gain).toBe(390);
        expect(out.steps[0].spawned).toEqual([]);
        expect(keysOf(out.steps[0].cleared)).toEqual(keysOf(want));
        expect(round.moves).toBe(MOVES - 1);
        expect(round.score).toBe(390);
        expect(round.kinds.flat().every((k) => k === 'normal')).toBe(true);
        expect(ctl.pending()).toBe(0);
    });

    it('a bomb + line combo works on a diagonal stage (4-6): 39 stones, 1110', () => {
        const { round, ctl } = roundWith();
        const diagonal = new Round(ctl.rng, { stages: [{ ...STAGES[3], goal: Infinity }] });
        setBoard(diagonal.board, round.board);
        for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) diagonal.kinds[r][c] = 'normal';
        setKind(diagonal, 'bomb', 4, 3);
        setKind(diagonal, 'lineRow', 5, 4);
        // Diagonal swap (4,3) <-> (5,4): the combo is centered on (5,4), its 3 rows and 3 columns, plus the pair.
        const want = cellsWhere((r, c) => Math.abs(r - 5) <= 1 || Math.abs(c - 4) <= 1);
        expect(want).toContainEqual(pos(4, 3));
        ctl.next(...refillValues(want));
        const out = diagonal.swap(pos(4, 3), pos(5, 4));
        expect(out.accepted).toBe(true);
        if (!out.accepted) return;
        expect(out.steps[0].count).toBe(39);
        expect(out.steps[0].gain).toBe(1110);
        expect(keysOf(out.steps[0].cleared)).toEqual(keysOf(want));
        expect(diagonal.moves).toBe(19);
    });

    it('a combo works on a knight stage (7-9): the 2 x 1 swap is accepted and clears row 6 and column 5', () => {
        const { round, ctl } = roundWith();
        const knight = new Round(ctl.rng, { stages: [{ ...STAGES[6], goal: Infinity }] });
        setBoard(knight.board, round.board);
        for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) knight.kinds[r][c] = 'normal';
        setKind(knight, 'lineCol', 4, 4);
        setKind(knight, 'lineRow', 6, 5);
        // Knight swap (4,4) <-> (6,5): line + line, centered on (6,5). (4,4) is outside the area: that stone stays.
        const want = cellsWhere((r, c) => r === 6 || c === 5);
        ctl.next(...refillValues(want));
        const out = knight.swap(pos(4, 4), pos(6, 5));
        expect(out.accepted).toBe(true);
        if (!out.accepted) return;
        expect(out.steps[0].count).toBe(15);
        expect(out.steps[0].gain).toBe(390);
        expect(keysOf(out.steps[0].cleared)).toEqual(keysOf(want));
        expect(knight.moves).toBe(19);
        // The stone from (6,5) is outside the area: it stays a row line stone, falling one cell with column 4.
        expect(knight.kinds.flat().filter((k) => k !== 'normal')).toEqual(['lineRow']);
        expect(knight.kinds[5][4]).toBe('lineRow');
    });

    it('a special stone caught in a combo fires as usual (diagonal stage, cross at (5,0)): 22 stones, 600', () => {
        const { round, ctl } = roundWith();
        const diagonal = new Round(ctl.rng, { stages: [{ ...STAGES[3], goal: Infinity }] });
        setBoard(diagonal.board, round.board);
        for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) diagonal.kinds[r][c] = 'normal';
        setKind(diagonal, 'lineRow', 4, 3);
        setKind(diagonal, 'lineCol', 5, 4);
        setKind(diagonal, 'cross', 5, 0);
        // Centered on (5,4): row 5 and column 4; the cross at (5,0) adds column 0.
        const want = cellsWhere((r, c) => r === 5 || c === 4 || c === 0);
        ctl.next(...refillValues(want));
        const out = diagonal.swap(pos(4, 3), pos(5, 4));
        expect(out.accepted).toBe(true);
        if (!out.accepted) return;
        expect(out.steps[0].count).toBe(22);
        expect(out.steps[0].gain).toBe(600);
        expect(keysOf(out.steps[0].cleared)).toEqual(keysOf(want));
        expect(ctl.pending()).toBe(0);
    });

    it('the combo pair does not set off its own line effects', () => {
        const { round, ctl } = roundWith();
        // After swapping (3,3) and (4,3): (3,3) holds the row line stone (from (4,3)); the combo is centered on (4,3).
        setKind(round, 'lineRow', 4, 3);
        setKind(round, 'lineCol', 3, 3);
        const want = cellsWhere((r, c) => r === 4 || c === 3);
        ctl.next(...refillValues(want));
        const out = round.swap(pos(3, 3), pos(4, 3));
        expect(out.accepted).toBe(true);
        if (!out.accepted) return;
        expect(out.steps[0].count).toBe(15);
        expect(out.steps[0].cleared.filter((p) => p.r === 3)).toEqual([pos(3, 3)]);
    });
});

describe('Round: moves, ending and shuffling with special stones', () => {
    it('on the last move a special stone is still made, goes off and scores, then the play ends without a shuffle', () => {
        const { round, ctl } = roundWith(four());
        ctl.next(0, 0.2, 0.4);
        round.moves = 1;
        const out = round.swap(pos(6, 2), pos(7, 2));
        expect(out.accepted && out.next).toBe('ending');
        expect(round.moves).toBe(0);
        expect(round.score).toBe(60);
        expect(round.kinds[7][2]).toBe('lineCol');
    });

    it('never asks for a shuffle while a colour stone is on the board', () => {
        const rows = stamp(uniqueBoard(8, 8), 9, [[7, 0], [7, 1], [6, 2]]);
        const { round, ctl } = roundWith(rows);
        round.board[0][7] = RAINBOW;
        setKind(round, 'rainbow', 0, 7);
        ctl.next(0, 0.2, 0.4);
        const out = round.swap(pos(6, 2), pos(7, 2));
        expect(out.accepted && out.next).toBe('idle');
        expect(hasMove(round.board)).toBe(true);
    });

    it('counts a combo pair as the only move, so the round stays idle instead of shuffling', () => {
        const { round, ctl } = roundWith(four());
        setKind(round, 'lineRow', 0, 0);
        setKind(round, 'bomb', 0, 1);
        ctl.next(0, 0.2, 0.4); // refills at (7,0), (7,1), (7,3): colours 0, 1, 2 (no match, no normal move)
        const out = round.swap(pos(6, 2), pos(7, 2));
        expect(out.accepted && out.next).toBe('idle');
        expect(hasMove(round.board)).toBe(false);
        expect(hasMove(round.board, swapPartners, false, round.kinds)).toBe(true);
        // The cleared cells are in the bottom row, so the stones above fall one row down: the pair is now on row 1.
        expect(findMove(round.board, swapPartners, round.kinds)).toEqual([pos(1, 0), pos(1, 1)]);
    });

    it('reshuffle accepts a board whose only move is a combo pair, keeping each kind with its stone', () => {
        const stuck = Array.from({ length: 8 }, (_, r) => Array.from({ length: 8 }, (_, c) => (r + 2 * c) % 6));
        const { round, ctl } = roundWith(stuck);
        setKind(round, 'lineRow', 3, 3);
        setKind(round, 'bomb', 3, 4);
        // Values near 1 keep every stone in place, so every arrangement tried is the current one.
        ctl.next(...Array.from({ length: 63 * 100 }, () => 0.999));
        const pairs = () => round.board.flat().map((v, i) => `${v}:${round.kinds.flat()[i]}`).sort();
        const before = pairs();
        expect(round.reshuffle()).toBe(false);
        expect(pairs()).toEqual(before);
        expect(findMatches(round.board)).toEqual([]);
        expect(findMove(round.board, swapPartners, round.kinds)).toEqual([pos(3, 3), pos(3, 4)]);
    });

    it('reshuffle keeps every stone with its kind', () => {
        const stuck = Array.from({ length: 8 }, (_, r) => Array.from({ length: 8 }, (_, c) => (r + 2 * c) % 6));
        const { round } = roundWith(stuck);
        setKind(round, 'lineRow', 1, 1);
        setKind(round, 'bomb', 4, 5);
        const pairs = () => round.board.flat().map((v, i) => `${v}:${round.kinds.flat()[i]}`).sort();
        const before = pairs();
        expect(round.reshuffle()).toBe(false);
        expect(pairs()).toEqual(before);
        expect(findMatches(round.board)).toEqual([]);
    });
});
