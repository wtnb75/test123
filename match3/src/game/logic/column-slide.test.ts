// The column-slide stages (docs/spec/column-slide.md): stages 10-12 slide a whole row or column one cell with wrap.
import { describe, expect, it } from 'vitest';
import { MOVES } from '../params';
import {
    RAINBOW,
    createBoard,
    findMatches,
    findSlideMove,
    hasSlideMove,
    hasMove,
    normalKinds,
    oppositeSlide,
    slideDest,
    slideLine,
    shuffleBoard,
    swapPartners,
    type Kind,
    type Kinds,
} from './board';
import { findSlideHint } from './hint';
import {
    initialInput,
    pressSlideKey,
    swipeSlide,
    tapSlideStone,
    type InputState,
} from './input';
import { Round } from './round';
import { STAGES, afterTurn, type StageDef } from './stages';
import { controlled, pos, seeded, setBoard, stamp, uniqueBoard } from './testing';

const slideStage = (moves = 5, goal = 100000): StageDef => ({ goal, moves, slide: true });

function slideRound(il = controlled(3)) {
    const round = new Round(il.rng, { stages: [slideStage()] });
    return { round, ctl: il };
}

const withRainbow = (rows: ReturnType<typeof uniqueBoard>, at: [number, number]) => {
    rows[at[0]][at[1]] = RAINBOW;
    return rows;
};

describe('slide helpers', () => {
    it('wraps the destination at the edge of the row or column', () => {
        expect(slideDest(pos(3, 7), 'right', 8, 8)).toEqual(pos(3, 0));
        expect(slideDest(pos(3, 0), 'left', 8, 8)).toEqual(pos(3, 7));
        expect(slideDest(pos(7, 2), 'down', 8, 8)).toEqual(pos(0, 2));
        expect(slideDest(pos(0, 2), 'up', 8, 8)).toEqual(pos(7, 2));
        expect(slideDest(pos(3, 3), 'right', 8, 8)).toEqual(pos(3, 4));
        expect(oppositeSlide('right')).toBe('left');
        expect(oppositeSlide('left')).toBe('right');
        expect(oppositeSlide('up')).toBe('down');
        expect(oppositeSlide('down')).toBe('up');
    });

    it('slides a row or column one cell with the edge stone wrapping round, kinds included', () => {
        const board = [
            [0, 1, 2, 3, 4, 5, 6, 7],
            [10, 11, 12, 13, 14, 15, 16, 17],
        ];
        const kinds: Kinds = normalKinds(2, 8);
        kinds[0][0] = 'bomb';
        kinds[0][7] = 'lineCol';
        slideLine(board, pos(0, 0), 'right', kinds);
        expect(board[0]).toEqual([7, 0, 1, 2, 3, 4, 5, 6]);
        expect(board[1]).toEqual([10, 11, 12, 13, 14, 15, 16, 17]);
        expect(kinds[0][0]).toBe('lineCol');
        expect(kinds[0][1]).toBe('bomb');
        expect(kinds[0][7]).toBe('normal');
        slideLine(board, pos(0, 0), 'left', kinds);
        expect(board[0]).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
        expect(kinds[0][0]).toBe('bomb');
        expect(kinds[0][7]).toBe('lineCol');
        slideLine(board, pos(0, 0), 'down', kinds);
        expect(board[0][0]).toBe(10);
        expect(board[1][0]).toBe(0);
        expect(kinds[0][0]).toBe('normal');
        expect(kinds[1][0]).toBe('bomb');
    });
});

describe('slide moves on a slide stage', () => {
    it('slides a row right to make a match, clears the run and uses one move', () => {
        const { round, ctl } = slideRound();
        setBoard(round.board, stamp(uniqueBoard(8, 8), 9, [[2, 0], [1, 1], [3, 1]]));
        ctl.next(0, 0.2, 0.4);
        const out = round.slide(pos(2, 0), 'right');
        expect(out.accepted).toBe(true);
        if (!out.accepted) return;
        expect(out.steps[0].cleared).toEqual([pos(1, 1), pos(2, 1), pos(3, 1)]);
        expect(out.steps[0].gain).toBe(30);
        expect(round.moves).toBe(4);
        expect(round.score).toBe(30);
    });

    it('slides a column down and up with the edge stone wrapping to the other end', () => {
        const down = slideRound();
        setBoard(down.round.board, stamp(uniqueBoard(8, 8), 8, [[7, 2], [0, 1], [0, 3]]));
        down.ctl.next(0, 0.2, 0.4);
        const out = down.round.slide(pos(7, 2), 'down');
        expect(out.accepted).toBe(true);
        if (out.accepted) expect(out.steps[0].cleared).toEqual([pos(0, 1), pos(0, 2), pos(0, 3)]);

        const up = slideRound();
        setBoard(up.round.board, stamp(uniqueBoard(8, 8), 8, [[0, 2], [7, 1], [7, 3]]));
        up.ctl.next(0, 0.2, 0.4);
        const upOut = up.round.slide(pos(0, 2), 'up');
        expect(upOut.accepted).toBe(true);
        if (upOut.accepted) expect(upOut.steps[0].cleared).toEqual([pos(7, 1), pos(7, 2), pos(7, 3)]);
    });

    it('leaves the board and moves untouched when the slide makes no match', () => {
        const { round } = slideRound();
        setBoard(round.board, uniqueBoard(8, 8));
        const before = JSON.stringify(round.board);
        for (const dir of ['right', 'left', 'up', 'down'] as const) {
            expect(round.slide(pos(3, 3), dir)).toEqual({ accepted: false });
        }
        expect(JSON.stringify(round.board)).toBe(before);
        expect(round.moves).toBe(5);
        expect(round.score).toBe(0);
    });

    it('refuses swaps on a slide stage and rejects moves when moves run out', () => {
        const { round } = slideRound();
        setBoard(round.board, stamp(uniqueBoard(8, 8), 9, [[2, 0], [1, 1], [3, 1]]));
        expect(round.swap(pos(2, 0), pos(2, 1))).toEqual({ accepted: false });
        round.moves = 0;
        expect(round.slide(pos(2, 0), 'right')).toEqual({ accepted: false });
        expect(round.board[2][0]).toBe(9);
        const normal = new Round(seeded(1));
        expect(normal.slide(pos(2, 0), 'right')).toEqual({ accepted: false });
        round.moves = 5;
        expect(round.slide(pos(-1, 0), 'right')).toEqual({ accepted: false });
    });

    it('triggers a colour stone only when the swiped / selected stone is the colour stone', () => {
        const ignored = slideRound();
        setBoard(ignored.round.board, withRainbow(stamp(uniqueBoard(8, 8), 7, [[2, 0]]), [2, 1]));
        ignored.round.kinds[2][1] = 'rainbow';
        const before = JSON.stringify(ignored.round.board);
        expect(ignored.round.slide(pos(2, 0), 'right')).toEqual({ accepted: false });
        expect(JSON.stringify(ignored.round.board)).toBe(before);
        expect(ignored.round.moves).toBe(5);

        const fired = slideRound();
        setBoard(fired.round.board, withRainbow(stamp(uniqueBoard(8, 8), 7, [[2, 2], [5, 5], [0, 0]]), [2, 1]));
        fired.round.kinds[2][1] = 'rainbow';
        fired.ctl.next(0, 0.2, 0.4, 0.6);
        const out = fired.round.slide(pos(2, 1), 'right');
        expect(out.accepted).toBe(true);
        if (!out.accepted) return;
        expect(out.steps[0].cleared).toEqual([pos(0, 0), pos(2, 2), pos(2, 3), pos(5, 5)]);
        expect(out.steps[0].count).toBe(4);
        expect(out.steps[0].gain).toBe(60);
        expect(fired.round.moves).toBe(4);
    });

    it('wraps the colour stone partner when the colour stone slides out of an edge', () => {
        const { round, ctl } = slideRound();
        setBoard(round.board, withRainbow(stamp(uniqueBoard(8, 8), 7, [[2, 0]]), [2, 7]));
        round.kinds[2][7] = 'rainbow';
        // After sliding row 2 right, the colour stone is at (2,0) and the stone it moved toward is at (2,1).
        ctl.next(0, 0.2, 0.4);
        const out = round.slide(pos(2, 7), 'right');
        expect(out.accepted).toBe(true);
        if (out.accepted) expect(out.steps[0].cleared).toEqual([pos(2, 0), pos(2, 1)]);
    });

    it('puts a special stone the slide creates at the grabbed stone destination, or at the middle of the run', () => {
        const rows = () => stamp(uniqueBoard(8, 8), 9, [[2, 0], [0, 1], [1, 1], [3, 1]]);
        const grabbed = slideRound();
        setBoard(grabbed.round.board, rows());
        grabbed.ctl.next(0, 0.2, 0.4);
        const first = grabbed.round.slide(pos(2, 0), 'right');
        expect(first.accepted).toBe(true);
        if (first.accepted) {
            expect(first.steps[0].spawned).toEqual([{ r: 2, c: 1, color: 9, kind: 'lineRow' }]);
            expect(first.steps[0].count).toBe(4);
            expect(first.steps[0].gain).toBe(60);
        }

        const other = slideRound();
        setBoard(other.round.board, rows());
        other.ctl.next(0, 0.2, 0.4);
        const second = other.round.slide(pos(2, 5), 'right');
        expect(second.accepted).toBe(true);
        if (second.accepted) expect(second.steps[0].spawned).toEqual([{ r: 1, c: 1, color: 9, kind: 'lineRow' }]);
    });

    it('asks for a shuffle when a slide move leaves no slide move at all', () => {
        const { round, ctl } = slideRound();
        setBoard(round.board, stamp(uniqueBoard(8, 8), 9, [[2, 0], [1, 1], [3, 1]]));
        ctl.next(0, 0.2, 0.4);
        const out = round.slide(pos(2, 0), 'right');
        expect(out.accepted).toBe(true);
        if (!out.accepted) return;
        expect(findMatches(round.board)).toEqual([]);
        expect(hasSlideMove(round.board)).toBe(false);
        expect(out.next).toBe('shuffle');
    });
});

describe('slide moves, hints and generated boards', () => {
    it('finds the slide move and reports no move when no slide can clear anything', () => {
        const board = stamp(uniqueBoard(8, 8), 9, [[2, 0], [1, 1], [3, 1]]);
        expect(findSlideMove(board)).toEqual({ from: pos(2, 0), dir: 'right' });
        expect(hasSlideMove(board)).toBe(true);
        const stuck = uniqueBoard(8, 8);
        expect(findSlideMove(stuck)).toBeNull();
        expect(hasSlideMove(stuck)).toBe(false);
    });

    it('sees a colour stone as a slide move and counts its effect when hinting it', () => {
        const board = withRainbow(stamp(uniqueBoard(8, 8), 7, [[2, 2], [5, 5]]), [2, 1]);
        expect(findSlideMove(board)).toEqual({ from: pos(2, 1), dir: 'right' });
        const kinds = normalKinds(8, 8);
        kinds[2][1] = 'rainbow';
        expect(findSlideHint(board, kinds)).toEqual({ from: pos(2, 1), dir: 'right' });
    });

    it('hints a valid slide, preferring the lower starting row, then the larger clear, then search order', () => {
        const kinds = normalKinds(8, 8);
        const low = stamp(uniqueBoard(8, 8), 9, [[2, 0], [1, 1], [3, 1]]);
        stamp(low, 8, [[5, 0], [4, 1], [6, 1]]);
        expect(findSlideHint(low, kinds)).toEqual({ from: pos(5, 0), dir: 'right' });

        const count = stamp(uniqueBoard(8, 8), 8, [[2, 2], [3, 1], [3, 3]]);
        stamp(count, 7, [[2, 5], [3, 4], [3, 6], [3, 7]]);
        // Both vertical slides can start at row 6; the 4-run in column 5 beats the 3-run in column 2.
        expect(findSlideHint(count, kinds)).toEqual({ from: pos(6, 5), dir: 'down' });
        expect(findSlideHint(uniqueBoard(8, 8), kinds)).toBeNull();
    });

    it('builds and reshuffles boards with no match and at least one slide move', () => {
        const stuckWithRepeats = () =>
            Array.from({ length: 8 }, (_, r) => Array.from({ length: 8 }, (_, c) => (r + 2 * c) % 6));
        for (let seed = 1; seed <= 100; seed++) {
            const made = createBoard(8, 8, 6, seeded(seed), swapPartners, true);
            if (findMatches(made).length > 0 || !hasSlideMove(made)) expect.fail(`seed ${seed}: bad board from createBoard`);
        }
        for (let seed = 1; seed <= 30; seed++) {
            const round = new Round(seeded(seed), { index: 9 });
            if (findMatches(round.board).length > 0 || !hasSlideMove(round.board)) {
                expect.fail(`seed ${seed}: stage 10 started with a bad board`);
            }
            setBoard(round.board, stuckWithRepeats());
            round.reshuffle();
            if (findMatches(round.board).length > 0 || !hasSlideMove(round.board)) {
                expect.fail(`seed ${seed}: bad board after reshuffle`);
            }
            const shuffled = stuckWithRepeats();
            expect(shuffleBoard(shuffled, 6, seeded(seed), 100, undefined, swapPartners, true)).toBe(false);
            if (!hasSlideMove(shuffled)) expect.fail(`seed ${seed}: bad board after shuffleBoard`);
            const rebuilt = uniqueBoard(8, 8);
            expect(shuffleBoard(rebuilt, 6, seeded(seed), 0, undefined, swapPartners, true)).toBe(true);
            if (!hasSlideMove(rebuilt)) expect.fail(`seed ${seed}: bad board after rebuild`);
        }
        expect(hasMove(uniqueBoard(8, 8), swapPartners, true)).toBe(false);
    });
});

describe('slide input', () => {
    const limit = 17.6;

    it('swipes a row or column by direction with x winning a tie; any edge can slide outward', () => {
        expect(swipeSlide(pos(3, 3), limit - 0.1, 0)).toBe('pending');
        expect(swipeSlide(pos(3, 3), limit, 0)).toEqual({ from: pos(3, 3), dir: 'right' });
        expect(swipeSlide(pos(3, 3), -limit, 0)).toEqual({ from: pos(3, 3), dir: 'left' });
        expect(swipeSlide(pos(3, 3), 0, limit)).toEqual({ from: pos(3, 3), dir: 'down' });
        expect(swipeSlide(pos(3, 3), 0, -limit)).toEqual({ from: pos(3, 3), dir: 'up' });
        expect(swipeSlide(pos(3, 3), 20, 20)).toEqual({ from: pos(3, 3), dir: 'right' });
        expect(swipeSlide(pos(0, 0), -30, 0)).toEqual({ from: pos(0, 0), dir: 'left' });
    });

    it('taps a stone to select it, then taps an adjacent stone to slide in that direction', () => {
        const first = tapSlideStone(initialInput(), pos(3, 3));
        expect(first.state.selected).toEqual(pos(3, 3));
        expect(first.slide).toBeUndefined();
        const dirs: [ReturnType<typeof pos>, 'up' | 'down' | 'left' | 'right'][] = [
            [pos(2, 3), 'up'],
            [pos(4, 3), 'down'],
            [pos(3, 2), 'left'],
            [pos(3, 4), 'right'],
        ];
        for (const [to, dir] of dirs) {
            const out = tapSlideStone(first.state, to);
            expect(out.slide).toEqual({ from: pos(3, 3), dir });
            expect(out.state.selected).toBeNull();
            expect(out.state.lastTouched).toEqual(to);
            expect(out.state.cursorVisible).toBe(false);
        }
        const diagonal = tapSlideStone(first.state, pos(4, 4));
        expect(diagonal.slide).toBeUndefined();
        expect(diagonal.state.selected).toEqual(pos(4, 4));
        const far = tapSlideStone(first.state, pos(3, 5));
        expect(far.slide).toBeUndefined();
        expect(far.state.selected).toEqual(pos(3, 5));
        const again = tapSlideStone(first.state, pos(3, 3));
        expect(again.slide).toBeUndefined();
        expect(again.state.selected).toEqual(pos(3, 3));
    });

    it('keys: shows a hidden cursor first, arrows move it or slide the selected line, Space toggles selection', () => {
        const hidden: InputState = { ...initialInput(), lastTouched: pos(2, 2) };
        const shown = pressSlideKey(hidden, 'ArrowRight');
        expect(shown.slide).toBeUndefined();
        expect(shown.state.cursorVisible).toBe(true);
        expect(shown.state.cursor).toEqual(pos(2, 2));
        const hiddenSelected: InputState = { ...initialInput(), selected: pos(1, 1) };
        expect(pressSlideKey(hiddenSelected, 'ArrowRight').state.cursor).toEqual(pos(1, 1));
        expect(pressSlideKey(initialInput(), 'ArrowRight').state.cursor).toEqual(pos(3, 3));
        expect(pressSlideKey(initialInput(), 'x').state).toEqual(initialInput());

        const at = (selected: InputState['selected'], cursor = selected ?? pos(3, 3)): InputState => ({
            ...initialInput(),
            selected,
            cursor,
            cursorVisible: true,
        });
        for (const [key, dir] of [
            ['ArrowUp', 'up'],
            ['ArrowDown', 'down'],
            ['ArrowLeft', 'left'],
            ['ArrowRight', 'right'],
        ] as const) {
            const out = pressSlideKey(at(pos(0, 0)), key);
            expect(out.slide).toEqual({ from: pos(0, 0), dir });
            expect(out.state.selected).toBeNull();
            expect(out.state.cursor).toEqual(pos(0, 0));
        }
        const moved = pressSlideKey(at(null, pos(3, 3)), 'ArrowRight');
        expect(moved.slide).toBeUndefined();
        expect(moved.state.cursor).toEqual(pos(3, 4));
        const edge = pressSlideKey(at(null, pos(0, 0)), 'ArrowUp');
        expect(edge.state.cursor).toEqual(pos(0, 0));
        const picked = pressSlideKey(at(null, pos(2, 2)), ' ');
        expect(picked.state.selected).toEqual(pos(2, 2));
        expect(pressSlideKey(picked.state, 'Enter').state.selected).toBeNull();
        expect(pressSlideKey(at(pos(3, 3)), 'Escape').state.selected).toBeNull();
        const resizelected = pressSlideKey(at(pos(2, 2), pos(3, 3)), ' ');
        expect(resizelected.slide).toBeUndefined();
        expect(resizelected.state.selected).toEqual(pos(3, 3));
    });
});

describe('stages 10-12 (column slide)', () => {
    it('has 12 stages with slide stages 10-12 and clears stage 9 into stage 10 and stage 12 into the all clear', () => {
        expect(STAGES).toHaveLength(12);
        expect(STAGES.slice(9).map((s) => s.slide)).toEqual([true, true, true]);
        expect(STAGES.slice(0, 9).every((s) => s.slide === undefined)).toBe(true);
        expect(afterTurn(STAGES, 8, STAGES[8].goal, 5)).toBe('stageClear');
        expect(afterTurn(STAGES, 11, STAGES[11].goal, 5)).toBe('allClear');
        const tenth = new Round(seeded(1), { index: 9, score: STAGES[8].goal });
        expect([tenth.stageNumber, tenth.moves, tenth.goal, tenth.isSlide]).toEqual([
            10,
            STAGES[9].moves,
            STAGES[9].goal,
            true,
        ]);
        expect(new Round(seeded(1)).isSlide).toBe(false);
        expect(new Round(seeded(1)).moves).toBe(MOVES);
    });

    it('keeps the earlier stages as they were', () => {
        expect(STAGES.slice(0, 9).map((s) => s.goal)).toEqual([1500, 3300, 5000, 7500, 10000, 12500, 15800, 18900, 22200]);
        expect(STAGES.slice(0, 9).map((s) => s.moves)).toEqual([MOVES, 25, 20, 20, 20, 20, 20, 20, 20]);
        const kinds: Kinds = normalKinds(8, 8);
        expect(kinds[0][0]).toBe<Kind>('normal');
    });
});
