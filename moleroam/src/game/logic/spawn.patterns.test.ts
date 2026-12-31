import { describe, expect, it } from 'vitest';
import { PARAMS } from '../params';
import { LANDSCAPE, PORTRAIT, stageLayout } from './layout';
import { distantCandidates, lineCandidates, pickComboPattern, planSpawn, rollDecoys, type SpawnPlan } from './spawn';

// docs/spec/combo-patterns.md: the combo shapes (cluster, line, surround, distant, sequence). Expected values are
// worked by hand from the spec; the board is 8 x 6 (hole = row * 8 + col) unless a test says portrait (6 x 8).

/** A rand() that returns the given values in order and fails if asked for more; `calls` counts the draws. */
const seq = (values: number[]): { rand: () => number; calls: () => number } => {
    let i = 0;
    return {
        rand: () => {
            if (i >= values.length) throw new Error(`rand() called more than ${values.length} times`);
            return values[i++];
        },
        calls: () => i,
    };
};

const holesOf = (plan: SpawnPlan[]): number[] => plan.map((p) => p.hole);
const kindsOf = (plan: SpawnPlan[]): string[] => plan.map((p) => p.kind);
const range = (n: number): number[] => Array.from({ length: n }, (_, i) => i);

const COMBO = 0.1; // under comboRate (0.2): a combo
// pattern draws (equal weights 1:1:1:1:1): [0, 1/5) cluster, [1/5, 2/5) line, [2/5, 3/5) surround,
// [3/5, 4/5) distant, [4/5, 1) sequence
const CLUSTER = 0;
const LINE = 0.3;
const SURROUND = 0.5;
const DISTANT = 0.7;
const SEQUENCE = 0.9;
const SEQUENCE_DELAYS = [0, PARAMS.comboSequenceDelayMs, 2 * PARAMS.comboSequenceDelayMs];

describe('pickComboPattern (equal weights: r * 5 against 1, 2, 3 and 4)', () => {
    it('picks cluster up to just under a fifth', () => {
        expect(pickComboPattern(0)).toBe('cluster');
        expect(pickComboPattern(0.1999)).toBe('cluster'); // 0.9995 < 1
    });

    it('picks line from a fifth up to just under two fifths', () => {
        expect(pickComboPattern(0.2)).toBe('line'); // 1 is not below 1; below 2
        expect(pickComboPattern(0.3999)).toBe('line'); // 1.9995
    });

    it('picks surround from two fifths up to just under three fifths', () => {
        expect(pickComboPattern(0.4)).toBe('surround'); // 2 is not below 2; below 3
        expect(pickComboPattern(0.5999)).toBe('surround'); // 2.9995
    });

    it('picks distant from three fifths up to just under four fifths', () => {
        expect(pickComboPattern(0.6)).toBe('distant'); // 3 is not below 3; below 4
        expect(pickComboPattern(0.7999)).toBe('distant'); // 3.9995
    });

    it('picks sequence from four fifths up', () => {
        expect(pickComboPattern(0.8)).toBe('sequence'); // 4 is not below 4
        expect(pickComboPattern(0.9999)).toBe('sequence');
    });

    it('leaves sequence out of the draw when there is no run: r * 4 against 1, 2 and 3', () => {
        expect(pickComboPattern(0.2499, false)).toBe('cluster');
        expect(pickComboPattern(0.25, false)).toBe('line');
        expect(pickComboPattern(0.4999, false)).toBe('line');
        expect(pickComboPattern(0.5, false)).toBe('surround');
        expect(pickComboPattern(0.7499, false)).toBe('surround');
        expect(pickComboPattern(0.75, false)).toBe('distant');
        expect(pickComboPattern(0.9999, false)).toBe('distant');
        expect(pickComboPattern(1, false)).toBe('distant'); // a draw of 1 is tolerated
    });

    it('follows the weights in PARAMS: with 2:1:1:1:1 (total 6), the thresholds sit at 2, 3, 4 and 5 sixths', () => {
        const params = PARAMS as unknown as Record<string, number>;
        const saved = [
            params.comboWeightCluster,
            params.comboWeightLine,
            params.comboWeightSurround,
            params.comboWeightDistant,
            params.comboWeightSequence,
        ];
        try {
            params.comboWeightCluster = 2;
            expect(pickComboPattern(0.3333)).toBe('cluster'); // 1.9998 < 2
            expect(pickComboPattern(0.3334)).toBe('line'); // 2.0004
            expect(pickComboPattern(0.4999)).toBe('line'); // 2.9994 < 3
            expect(pickComboPattern(0.5)).toBe('surround'); // 3 is not below 3; below 4
            expect(pickComboPattern(0.6666)).toBe('surround'); // 3.9996 < 4
            expect(pickComboPattern(0.6667)).toBe('distant'); // 4.0002
            expect(pickComboPattern(0.8333)).toBe('distant'); // 4.9998 < 5
            expect(pickComboPattern(0.8334)).toBe('sequence'); // 5.0004
        } finally {
            [
                params.comboWeightCluster,
                params.comboWeightLine,
                params.comboWeightSurround,
                params.comboWeightDistant,
                params.comboWeightSequence,
            ] = saved;
        }
    });
});

describe('lineCandidates on an empty board', () => {
    it('counts 116 runs on the landscape board: right 36, down 32, down-right 24, down-left 24', () => {
        expect(lineCandidates(range(48), LANDSCAPE)).toHaveLength(116);
    });

    it('counts 116 runs on the portrait board: right 32, down 36, down-right 24, down-left 24', () => {
        expect(lineCandidates(range(48), PORTRAIT)).toHaveLength(116);
    });

    it('orders runs by start hole, then right, down, down-right, down-left', () => {
        const runs = lineCandidates(range(48), LANDSCAPE);
        // start 0: right, down, down-right (down-left would leave the board); start 1: right, down, down-right
        expect(runs.slice(0, 6)).toEqual([
            [0, 1, 2],
            [0, 8, 16],
            [0, 9, 18],
            [1, 2, 3],
            [1, 9, 17],
            [1, 10, 19],
        ]);
    });

    it('includes the down-left run from start 2 (2, 9, 16) and from start 7 (7, 14, 21)', () => {
        const runs = lineCandidates(range(48), LANDSCAPE).map((r) => r.join());
        expect(runs).toContain('2,9,16');
        expect(runs).toContain('7,14,21');
    });

    it('does not wrap a run across rows: 6-7-8 (right) and 8-15-22 (down-left) are not runs', () => {
        const runs = lineCandidates(range(48), LANDSCAPE).map((r) => r.join());
        expect(runs).toContain('5,6,7');
        expect(runs).not.toContain('6,7,8');
        expect(runs).not.toContain('8,15,22');
        expect(runs.some((r) => r.startsWith('40,'))).toBe(true); // start 40 only runs right (40, 41, 42)
        expect(runs).not.toContain('40,48,56'); // down from the last row leaves the board
    });

    it('never makes a run that is not three holes in one straight, board-aligned step', () => {
        for (const layout of [LANDSCAPE, PORTRAIT]) {
            for (const run of lineCandidates(range(layout.cols * layout.rows), layout)) {
                const [a, b, c] = run.map((h) => ({ col: h % layout.cols, row: Math.floor(h / layout.cols) }));
                const dc = b.col - a.col;
                const dr = b.row - a.row;
                const ok = Math.abs(dc) <= 1 && Math.abs(dr) <= 1 && (dc !== 0 || dr !== 0);
                if (!ok || c.col - b.col !== dc || c.row - b.row !== dr) expect.fail(`not a line: ${run}`);
            }
        }
    });
});

describe('lineCandidates with holes in use', () => {
    it('drops every run that contains a used hole', () => {
        const free = range(48).filter((h) => h !== 1);
        const runs = lineCandidates(free, LANDSCAPE);
        expect(runs.every((r) => !r.includes(1))).toBe(true);
        // hole 1 (row 0, col 1) as the first hole: right (1, 2, 3), down (1, 9, 17), down-right (1, 10, 19);
        // down-left (1, 8, 15) leaves the board. As the middle: right (0, 1, 2) only. As the last: none (row 0).
        // So 4 runs are dropped
        expect(runs).toHaveLength(116 - 4);
    });

    it('finds no run when the free holes are only two', () => {
        expect(lineCandidates([0, 1], LANDSCAPE)).toEqual([]);
    });
});

describe('planSpawn: combo pattern draw', () => {
    it('draws the pattern right after the combo roll: roll, pattern, then a cluster draws anchor, neighbours and kinds', () => {
        const r = seq([COMBO, CLUSTER, 0, 0, 0.99, 0.9, 0.99, 0.99, 0.99, 0.1, 0.5, 0.99, 0.99, 0.99]);
        const plan = planSpawn([], r.rand);
        expect(plan).toEqual([
            { hole: 0, kind: 'mole' },
            { hole: 1, kind: 'cat' },
            { hole: 9, kind: 'mole' },
        ]);
        expect(r.calls()).toBe(14);
    });

    it('does not draw a pattern when there is no combo: a single spawn takes roll, hole, kind rolls only', () => {
        const r = seq([0.5, 0, 0.5, 0.99, 0.99, 0.99]);
        expect(planSpawn([], r.rand)).toEqual([{ hole: 0, kind: 'mole' }]);
        expect(r.calls()).toBe(6);
    });

    it('does not draw a pattern when the combo roll is exactly comboRate', () => {
        const r = seq([0.2, 0, 0.5, 0.99, 0.99, 0.99]);
        expect(planSpawn([], r.rand)).toHaveLength(1);
        expect(r.calls()).toBe(6);
    });

    it('does not draw a pattern when room is under comboSize, even with a combo-sized roll', () => {
        const r = seq([0, 0.5, 0.99, 0.99, 0.99]); // 2 pops out: room 2, no combo roll; hole pick 0 -> 2
        expect(planSpawn([0, 1], r.rand)).toEqual([{ hole: 2, kind: 'mole' }]);
        expect(r.calls()).toBe(5);
    });
});

describe('planSpawn: line combo', () => {
    it('makes three moles on the run picked by one draw, with no kind or decoy draws', () => {
        // 116 runs: draw 0 -> the first run (0, 1, 2)
        const r = seq([COMBO, LINE, 0]);
        const plan = planSpawn([], r.rand);
        expect(plan).toEqual([
            { hole: 0, kind: 'mole' },
            { hole: 1, kind: 'mole' },
            { hole: 2, kind: 'mole' },
        ]);
        expect(r.calls()).toBe(3);
        // the decoy step draws nothing for a plan of moles (a fourth draw would throw)
        expect(rollDecoys(plan, r.rand).map((p) => p.decoy)).toEqual([false, false, false]);
        expect(r.calls()).toBe(3);
    });

    it('picks the run by floor(draw * count): 0.5 -> index 58, and a draw of 1 -> the last run', () => {
        const runs = lineCandidates(range(48), LANDSCAPE);
        expect(holesOf(planSpawn([], seq([COMBO, LINE, 0.5]).rand))).toEqual(runs[58]);
        expect(holesOf(planSpawn([], seq([COMBO, LINE, 1]).rand))).toEqual(runs[115]);
    });

    it('lists the pops from the start of the run to its end, for a down-left run', () => {
        // (2, 9, 16) is the down-left run of start 2: columns 2, 1, 0
        const runs = lineCandidates(range(48), LANDSCAPE);
        const index = runs.findIndex((r) => r.join() === '2,9,16');
        const plan = planSpawn([], seq([COMBO, LINE, (index + 0.5) / runs.length]).rand);
        expect(holesOf(plan)).toEqual([2, 9, 16]);
        expect(kindsOf(plan)).toEqual(['mole', 'mole', 'mole']);
    });

    it('never uses a used hole: every run through hole 1 is out, so draw 0 gives the first free run', () => {
        // used [1] (room 3): the first remaining run in order is start 0 down (0, 8, 16), since (0, 1, 2) has hole 1
        const plan = planSpawn([1], seq([COMBO, LINE, 0]).rand);
        expect(holesOf(plan)).toEqual([0, 8, 16]);
    });

    it('stays inside the portrait board and does not wrap: all runs are straight on 6 columns', () => {
        const runs = lineCandidates(range(48), PORTRAIT);
        const plan = planSpawn([], seq([COMBO, LINE, 0.5]).rand, PORTRAIT);
        expect(holesOf(plan)).toEqual(runs[58]);
        expect(runs.map((r) => r.join())).not.toContain('4,5,6'); // 5 -> 6 wraps to the next row on 6 columns
        expect(runs.map((r) => r.join())).toContain('3,4,5');
    });

    it('falls back to a cluster when no run is free, without drawing the pattern again', () => {
        // free holes 0 and 1 only (all others used; the cap is raised so there is room for a combo): no run of three
        const used = range(48).filter((h) => h > 1);
        const r = seq([COMBO, LINE, 0, 0.99, 0.5, 0.99, 0.99, 0.99, 0.5, 0.99, 0.99, 0.99]);
        // cluster draws: anchor 0 -> hole 0; near [1]: pick 0.99 -> 1; then kinds for two pops (mole, mole)
        const plan = planSpawn(used, r.rand, LANDSCAPE, 49);
        expect(holesOf(plan)).toEqual([0, 1]);
        expect(kindsOf(plan)).toEqual(['mole', 'mole']);
        expect(r.calls()).toBe(12);
    });
});

describe('planSpawn: sequence combo', () => {
    it('makes three moles on the run picked by one draw, delayed by comboSequenceDelayMs each, with no kind or decoy draws', () => {
        expect(PARAMS.comboSequenceDelayMs).toBe(250);
        // 116 runs: draw 0 -> the first run (0, 1, 2)
        const r = seq([COMBO, SEQUENCE, 0]);
        const plan = planSpawn([], r.rand);
        expect(plan).toEqual([
            { hole: 0, kind: 'mole', delayMs: 0 },
            { hole: 1, kind: 'mole', delayMs: 250 },
            { hole: 2, kind: 'mole', delayMs: 500 },
        ]);
        expect(plan.map((p) => p.delayMs)).toEqual(SEQUENCE_DELAYS);
        expect(r.calls()).toBe(3);
        // the decoy step draws nothing for a plan of moles (a fourth draw would throw)
        expect(rollDecoys(plan, r.rand).map((p) => p.decoy)).toEqual([false, false, false]);
        expect(r.calls()).toBe(3);
    });

    it('picks the run by floor(draw * count): 0.5 -> index 58, and a draw of 1 -> the last run', () => {
        const runs = lineCandidates(range(48), LANDSCAPE);
        expect(holesOf(planSpawn([], seq([COMBO, SEQUENCE, 0.5]).rand))).toEqual(runs[58]);
        expect(holesOf(planSpawn([], seq([COMBO, SEQUENCE, 1]).rand))).toEqual(runs[115]);
    });

    it('lists the three holes from the start of the run to its end, for a down-left run', () => {
        const runs = lineCandidates(range(48), LANDSCAPE);
        const index = runs.findIndex((r) => r.join() === '2,9,16');
        const plan = planSpawn([], seq([COMBO, SEQUENCE, (index + 0.5) / runs.length]).rand);
        expect(holesOf(plan)).toEqual([2, 9, 16]);
        expect(kindsOf(plan)).toEqual(['mole', 'mole', 'mole']);
    });

    it('stays inside the portrait board and does not wrap', () => {
        const runs = lineCandidates(range(48), PORTRAIT);
        const plan = planSpawn([], seq([COMBO, SEQUENCE, 0.5]).rand, PORTRAIT);
        expect(holesOf(plan)).toEqual(runs[58]);
        expect(runs.map((r) => r.join())).not.toContain('4,5,6');
    });

    it('never uses a used hole: every run through hole 1 is out, so draw 0 gives the first free run', () => {
        const plan = planSpawn([1], seq([COMBO, SEQUENCE, 0]).rand);
        expect(holesOf(plan)).toEqual([0, 8, 16]);
    });

    it('is not chosen when no straight run of three free holes exists, and drops its weight from the draw', () => {
        // free holes 0, 1 and 4 have no straight run of three; only the distant pair [0, 4] is left:
        // without sequence the weights total 4, so 0.9 selects distant (not 0.7 as with five patterns)
        const blocked = range(48).filter((h) => h !== 0 && h !== 1 && h !== 4);
        const r = seq([COMBO, 0.9, 0]);
        const plan = planSpawn([], r.rand, LANDSCAPE, 4, blocked);
        expect(plan).toEqual([
            { hole: 0, kind: 'mole' },
            { hole: 4, kind: 'mole' },
        ]);
        expect(r.calls()).toBe(3);
    });

    it('is not chosen when the room is under comboSize: the roll is not even drawn, a normal single spawn instead', () => {
        // used [0, 1] leaves room 2 (< comboSize 3); free holes start at 2, and 0.1 * 46 -> index 4 -> hole 6
        const r = seq([0.1, 0.9, 0.99, 0.99, 0.99]);
        const plan = planSpawn([0, 1], r.rand, LANDSCAPE, 4);
        expect(plan).toEqual([{ hole: 6, kind: 'mole' }]);
        expect(r.calls()).toBe(5); // hole draw, then four kind rolls — no combo or pattern draw
    });

    it('reserves all three slots when the pattern is chosen: one pop out leaves room 3 and the sequence fills the cap', () => {
        // used [47], cap 4: room 3, exactly enough for the sequence (0, 1, 2)
        const plan = planSpawn([47], seq([COMBO, SEQUENCE, 0]).rand, LANDSCAPE, 4);
        expect(plan.map((p) => p.hole)).toEqual([0, 1, 2]);
        // the three pending holes count as used from now on: cap 4 is full, so the next check spawns nothing
        expect(planSpawn([47, 0, 1, 2], seq([]).rand, LANDSCAPE, 4)).toEqual([]);
        // with one more slot (cap 5) the room is 1, under comboSize: a single spawn, not a combo
        const next = planSpawn([47, 0, 1, 2], seq([0, 0.9, 0.99, 0.99, 0.99]).rand, LANDSCAPE, 5);
        expect(next).toEqual([{ hole: 3, kind: 'mole' }]);
    });
});

describe('planSpawn: surround combo', () => {
    it('makes a mole at the anchor and two cats on its neighbours, with no kind draws', () => {
        // anchor 0 (corner): near [1, 8, 9]: pick 0 -> 1, then near [8, 9]: pick 0.99 -> 9
        const r = seq([COMBO, SURROUND, 0, 0, 0.99]);
        const plan = planSpawn([], r.rand);
        expect(plan).toEqual([
            { hole: 0, kind: 'mole' },
            { hole: 1, kind: 'cat' },
            { hole: 9, kind: 'cat' },
        ]);
        expect(r.calls()).toBe(5);
    });

    it('picks the cats from the 8 neighbours of an inner anchor (9): 0, 1, 2, 8, 10, 16, 17, 18', () => {
        // anchor index 9 -> draw (9 + 0.5) / 48; neighbours in order [0, 1, 2, 8, 10, 16, 17, 18]
        const anchorDraw = 9.5 / 48;
        const first = planSpawn([], seq([COMBO, SURROUND, anchorDraw, 0, 0]).rand);
        expect(holesOf(first)).toEqual([9, 0, 1]);
        const last = planSpawn([], seq([COMBO, SURROUND, anchorDraw, 0.99, 0.99]).rand);
        expect(holesOf(last)).toEqual([9, 18, 17]);
    });

    it('never leaves the board from the last hole: the cats come from 38, 39 and 46 (neighbours of 47)', () => {
        const plan = planSpawn([], seq([COMBO, SURROUND, 0.999, 0, 0]).rand);
        expect(holesOf(plan)).toEqual([47, 38, 39]);
        expect(kindsOf(plan)).toEqual(['mole', 'cat', 'cat']);
    });

    it('skips neighbours that are in use', () => {
        // used [1]: free list starts at 0 (the anchor); free neighbours are 8 and 9
        const plan = planSpawn([1], seq([COMBO, SURROUND, 0, 0, 0]).rand);
        expect(holesOf(plan)).toEqual([0, 8, 9]);
    });

    it('makes one cat when only one neighbour is free', () => {
        // used: every neighbour of hole 0 but 8; the room is raised so a combo can happen
        const used = [1, 9];
        const r = seq([COMBO, SURROUND, 0, 0]);
        const plan = planSpawn(used, r.rand, LANDSCAPE, 5);
        expect(plan).toEqual([
            { hole: 0, kind: 'mole' },
            { hole: 8, kind: 'cat' },
        ]);
        expect(r.calls()).toBe(4);
    });

    it('makes the mole alone when every neighbour is in use', () => {
        const r = seq([COMBO, SURROUND, 0]);
        const plan = planSpawn([1, 8, 9], r.rand, LANDSCAPE, 6);
        expect(plan).toEqual([{ hole: 0, kind: 'mole' }]);
        expect(r.calls()).toBe(3);
    });

    it('gives each cat one decoy draw in plan order and none to the mole', () => {
        const r = seq([COMBO, SURROUND, 0, 0, 0.99, 0.3, 0.2999]);
        const plan = planSpawn([], r.rand);
        const rolled = rollDecoys(plan, r.rand);
        expect(rolled.map((p) => [p.hole, p.kind, p.decoy])).toEqual([
            [0, 'mole', false],
            [1, 'cat', false], // exactly decoyRate 0.3 is not a decoy
            [9, 'cat', true], // 0.2999 is
        ]);
        expect(r.calls()).toBe(7);
    });
});

const gridDistance = (a: number, b: number, layout = LANDSCAPE): number =>
    Math.hypot((a % layout.cols) - (b % layout.cols), Math.floor(a / layout.cols) - Math.floor(b / layout.cols));

describe('distantCandidates on an empty board', () => {
    it('counts 522 pairs on the stage 1 landscape board (8 x 6) and on the portrait board (6 x 8)', () => {
        expect(distantCandidates(range(48), LANDSCAPE)).toHaveLength(522);
        expect(distantCandidates(range(48), PORTRAIT)).toHaveLength(522);
    });

    it('counts 972 pairs on both stage 2 boards (10 x 6 landscape, 6 x 10 portrait)', () => {
        expect(distantCandidates(range(60), stageLayout(LANDSCAPE, 2))).toHaveLength(972);
        expect(distantCandidates(range(60), stageLayout(PORTRAIT, 2))).toHaveLength(972);
    });

    it('orders pairs by the lower hole, then the higher hole', () => {
        const pairs = distantCandidates(range(48), LANDSCAPE);
        expect(pairs.slice(0, 3)).toEqual([[0, 4], [0, 5], [0, 6]]);
        expect(pairs[pairs.length - 1]).toEqual([43, 47]);
        const sorted = [...pairs].sort((p, q) => p[0] - q[0] || p[1] - q[1]);
        expect(pairs).toEqual(sorted);
    });

    it('keeps pairs at least comboDistantMinCells (4) apart, and measures on the grid, not by hole number', () => {
        expect(PARAMS.comboDistantMinCells).toBe(4);
        const pairs = distantCandidates(range(48), LANDSCAPE);
        for (const [a, b] of pairs) {
            if (!(a < b) || gridDistance(a, b) < PARAMS.comboDistantMinCells) expect.fail(`bad pair ${a}, ${b}`);
        }
        const keys = pairs.map((p) => p.join());
        expect(keys).toContain('0,4'); // right 4 columns: exactly the minimum
        expect(keys).not.toContain('0,3'); // distance 3
        expect(keys).not.toContain('0,24'); // down 3 rows: distance 3
        expect(keys).not.toContain('0,26'); // column 2, row 3: sqrt(13) < 4
        expect(keys).toContain('0,27'); // column 3, row 3: sqrt(18) > 4
        expect(keys).toContain('6,8'); // column 6 row 0 and column 0 row 1: far on the grid though 2 apart by number
        expect(keys).not.toContain('1,24'); // column 1 row 0 and column 0 row 3: sqrt(10) < 4 though 23 apart by number
    });

    it('skips pairs with a hole in use', () => {
        const pairs = distantCandidates(range(48).filter((h) => h !== 1), LANDSCAPE);
        expect(pairs.every((p) => !p.includes(1))).toBe(true);
        expect(pairs).toHaveLength(522 - 29); // hole 1 (col 1, row 0) is at distance 4 or more from 29 holes
        expect(pairs).toContainEqual([0, 4]);
    });

    it('has no pair when the free holes are too close, and one pair only for free 0 and 4', () => {
        expect(distantCandidates([0, 1], LANDSCAPE)).toEqual([]);
        expect(distantCandidates([0, 3], LANDSCAPE)).toEqual([]);
        expect(distantCandidates([0], LANDSCAPE)).toEqual([]);
        expect(distantCandidates([0, 4], LANDSCAPE)).toEqual([[0, 4]]);
    });
});

describe('planSpawn: distant combo', () => {
    it('makes two moles at a pair at least the minimum apart, from one draw, with no kind or decoy draws', () => {
        const r = seq([COMBO, DISTANT, 0]);
        const plan = planSpawn([], r.rand);
        expect(plan).toEqual([
            { hole: 0, kind: 'mole' },
            { hole: 4, kind: 'mole' },
        ]);
        expect(plan).toHaveLength(2);
        expect(plan.length).toBeLessThanOrEqual(PARAMS.comboSize);
        expect(r.calls()).toBe(3);
        // the decoy step draws nothing for a plan of moles (a fourth draw would throw)
        expect(rollDecoys(plan, r.rand).map((p) => p.decoy)).toEqual([false, false]);
        expect(r.calls()).toBe(3);
    });

    it('picks the pair by floor(draw * count): 0.5 -> index 261 [10, 38], and a draw of 1 -> the last pair [43, 47]', () => {
        const pairs = distantCandidates(range(48), LANDSCAPE);
        expect(pairs[261]).toEqual([10, 38]);
        expect(holesOf(planSpawn([], seq([COMBO, DISTANT, 0.5]).rand))).toEqual([10, 38]);
        expect(holesOf(planSpawn([], seq([COMBO, DISTANT, 1]).rand))).toEqual([43, 47]);
    });

    it('keeps both holes inside the portrait board and at least the minimum apart', () => {
        const plan = planSpawn([], seq([COMBO, DISTANT, 0.5]).rand, PORTRAIT);
        expect(holesOf(plan)).toEqual(distantCandidates(range(48), PORTRAIT)[261]);
        const [a, b] = holesOf(plan);
        expect(a).toBeLessThan(b);
        expect(gridDistance(a, b, PORTRAIT)).toBeGreaterThanOrEqual(PARAMS.comboDistantMinCells);
        expect(kindsOf(plan)).toEqual(['mole', 'mole']);
    });

    it('never uses a hole in use and fits the room: one pop out leaves room 3, the pair takes 2', () => {
        const pairs = distantCandidates(range(48).filter((h) => h !== 1), LANDSCAPE);
        const plan = planSpawn([1], seq([COMBO, DISTANT, 0]).rand);
        expect(holesOf(plan)).toEqual(pairs[0]);
        expect(plan).toHaveLength(2);
        expect(holesOf(plan)).not.toContain(1);
    });

    it('picks the only pair when exactly one is far enough apart (free 0 and 4)', () => {
        // no straight run is free, so the sequence weight is out: 0.8 * 4 is in the distant range
        const used = range(48).filter((h) => h !== 0 && h !== 4);
        const r = seq([COMBO, 0.8, 0]);
        expect(planSpawn(used, r.rand, LANDSCAPE, 49)).toEqual([
            { hole: 0, kind: 'mole' },
            { hole: 4, kind: 'mole' },
        ]);
        expect(r.calls()).toBe(3);
    });

    it('falls back to a cluster when no pair is far enough apart, without drawing the pattern again', () => {
        // free holes 0 and 1 only: distance 1 < 4, so no pair; the cluster draws anchor 0, near 1, then two kinds
        const used = range(48).filter((h) => h > 1);
        const tail = [0, 0, 0.9, 0.99, 0.99, 0.99, 0.9, 0.99, 0.99, 0.99];
        const r = seq([COMBO, 0.8, ...tail]); // no free run: 0.8 * 4 -> distant
        const plan = planSpawn(used, r.rand, LANDSCAPE, 49);
        const asCluster = planSpawn(used, seq([COMBO, CLUSTER, ...tail]).rand, LANDSCAPE, 49);
        expect(plan).toEqual(asCluster);
        expect(plan).toEqual([
            { hole: 0, kind: 'mole' },
            { hole: 1, kind: 'mole' },
        ]);
        expect(r.calls()).toBe(12);
    });

    it('falls back to a one-hole cluster when the only two free holes (0 and 3) are too close and not neighbours', () => {
        // 0 and 3 are 3 apart (no pair) and not neighbours, so the cluster takes just the anchor 0
        const used = range(48).filter((h) => h !== 0 && h !== 3);
        const tail = [0, 0.9, 0.99, 0.99, 0.99];
        const r = seq([COMBO, 0.8, ...tail]); // no free run: 0.8 * 4 -> distant
        const plan = planSpawn(used, r.rand, LANDSCAPE, 49);
        expect(plan).toEqual([{ hole: 0, kind: 'mole' }]);
        expect(plan).toEqual(planSpawn(used, seq([COMBO, CLUSTER, ...tail]).rand, LANDSCAPE, 49));
        expect(r.calls()).toBe(7);
    });
});

describe('combo patterns over many seeded plans (oracle: board geometry)', () => {
    const seeded = (seed: number): (() => number) => {
        let a = seed;
        return () => {
            a = (a + 0x6d2b79f5) | 0;
            let t = Math.imul(a ^ (a >>> 15), 1 | a);
            t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    };

    it.each([
        ['landscape', LANDSCAPE],
        ['portrait', PORTRAIT],
    ])('on the %s board every combo is a cluster, a line of moles, a mole with two cats, two far-apart moles or three delayed moles in a line, on free holes', (_name, layout) => {
        const rand = seeded(777);
        const counts = { cluster: 0, line: 0, surround: 0, distant: 0, sequence: 0 };
        for (let trial = 0; trial < 20000; trial++) {
            const used = new Set<number>();
            const usedCount = Math.floor(rand() * 4); // 0..3 out: a combo needs room 3 in the early phase
            while (used.size < usedCount) used.add(Math.floor(rand() * layout.cols * layout.rows));
            const plan = planSpawn([...used], rand, layout, 4);
            if (plan.length < 2) continue;
            const holes = holesOf(plan);
            if (new Set(holes).size !== holes.length || holes.some((h) => used.has(h))) expect.fail(`bad holes ${holes}`);
            const pos = holes.map((h) => ({ col: h % layout.cols, row: Math.floor(h / layout.cols) }));
            const near = (i: number): boolean =>
                Math.abs(pos[i].col - pos[0].col) <= 1 && Math.abs(pos[i].row - pos[0].row) <= 1;
            const step = { dc: pos[1].col - pos[0].col, dr: pos[1].row - pos[0].row };
            const straight =
                plan.length === 3 &&
                Math.abs(step.dc) <= 1 &&
                Math.abs(step.dr) <= 1 &&
                pos[2].col - pos[1].col === step.dc &&
                pos[2].row - pos[1].row === step.dr;
            const kinds = kindsOf(plan);
            const farMoles =
                plan.length === 2 &&
                kinds.every((k) => k === 'mole') &&
                gridDistance(holes[0], holes[1], layout) >= PARAMS.comboDistantMinCells;
            const delayed = plan.map((p) => p.delayMs);
            if (farMoles) {
                counts.distant++;
                if (delayed.some((d) => d !== undefined)) expect.fail(`delays on distant ${holes}`);
            } else if (kinds.every((k) => k === 'mole') && straight && delayed.some((d) => d !== undefined)) {
                if (delayed.join() !== SEQUENCE_DELAYS.join()) expect.fail(`bad sequence delays ${delayed}`);
                counts.sequence++;
            } else if (kinds.every((k) => k === 'mole') && straight && !near(2)) {
                if (delayed.some((d) => d !== undefined)) expect.fail(`delays on line ${holes}`);
                counts.line++;
            } else if (kinds[0] === 'mole' && kinds.slice(1).every((k) => k === 'cat')) {
                if (delayed.some((d) => d !== undefined)) expect.fail(`delays on surround ${holes}`);
                if (!pos.slice(1).every((_p, i) => near(i + 1))) expect.fail(`cats not around the mole ${holes}`);
                counts.surround++;
            } else {
                if (delayed.some((d) => d !== undefined)) expect.fail(`delays on cluster ${holes}`);
                if (!pos.slice(1).every((_p, i) => near(i + 1))) expect.fail(`cluster not adjacent ${holes}`);
                counts.cluster++;
            }
        }
        // guard against a vacuous run: every shape came up
        expect(counts.cluster).toBeGreaterThan(0);
        expect(counts.line).toBeGreaterThan(0);
        expect(counts.surround).toBeGreaterThan(0);
        expect(counts.distant).toBeGreaterThan(0);
        expect(counts.sequence).toBeGreaterThan(0);
    });
});
