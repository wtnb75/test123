import { TURN_LIMIT } from '../params';
import { describe, expect, it } from 'vitest';
import { points, stateOf } from './fixtures';
import { bannedPair, isPrimaryButton, pressAction, releaseWasMissed,
    fingerFor, hintSwap, isFirstPlayerTurn, isFirstTurn, newHintMemory, placeHintCell, resolveRelease, selectionWhileDragging,
    type HintMemory,
} from './interaction';
import { applyMove, legalMoves, isSwappable, PLAYER, CPU, newState, type State } from './rules';

const state = stateOf('oxo ... ...');

describe('resolveRelease', () => {
    it.each([
        ['places on a tapped empty cell', null, 4, 4, null, { kind: 'place', at: 4 }],
        ['places and drops the selection', 0, 4, 4, null, { kind: 'place', at: 4 }],
        ['selects a tapped stone', null, 0, 0, 0, null],
        ['deselects the stone tapped again', 0, 0, 0, null, null],
        ['swaps the selected stone with a tapped neighbor', 0, 1, 1, null, { kind: 'swap', a: 0, b: 1 }],
        ['reselects a stone that cannot be swapped', 0, 2, 2, 2, null],
        ['swaps on a drag to a neighbor', null, 0, 1, null, { kind: 'swap', a: 0, b: 1 }],
        ['cancels a drag to an empty cell', 2, 0, 3, null, null],
        ['cancels a drag to a stone that cannot be swapped', 2, 0, 2, null, null],
        ['cancels a drag off the board', 2, 0, null, null, null],
        ['ignores a press on an empty cell released elsewhere', 0, 4, 5, 0, null],
        ['deselects on a tap outside the board', 0, null, null, null, null],
        ['ignores a press outside released on the board', 0, null, 4, 0, null],
    ])('%s', (_, selected, pressed, released, nextSelected, move) => {
        expect(resolveRelease(state, selected, pressed, released)).toEqual({ selected: nextSelected, move });
    });
});

describe('selectionWhileDragging', () => {
    it('keeps only the pressed stone selected', () => {
        expect(selectionWhileDragging(0, 0)).toBe(0);
        expect(selectionWhileDragging(2, 0)).toBeNull();
        expect(selectionWhileDragging(null, 0)).toBeNull();
    });
});

describe('hints', () => {
    it('taps the center, or the lowest free cell when the center is taken', () => {
        expect(placeHintCell(newState())).toBe(4);
        expect(placeHintCell(stateOf('x.. .x. ...'))).toBe(1);
    });

    it('knows the first turn of the player in either order', () => {
        expect(isFirstPlayerTurn(newState())).toBe(true);
        expect(isFirstPlayerTurn({ ...newState(CPU), turns: 1 })).toBe(true);
        expect(isFirstPlayerTurn({ ...newState(), turns: 2 })).toBe(false);
    });

    it('counts the first turn of both sides in two-player mode', () => {
        expect(isFirstTurn(newState(), true)).toBe(true);
        expect(isFirstTurn({ ...newState(), turns: 1, turn: CPU }, true)).toBe(true);
        expect(isFirstTurn({ ...newState(), turns: 2 }, true)).toBe(false);
        expect(isFirstTurn(newState())).toBe(true);
        expect(isFirstTurn({ ...newState(), turns: 1 }, false)).toBe(false);
    });

    it('skips a swap that completes a CPU line', () => {
        // Swapping cells 1 and 4 would give the CPU a point right away.
        expect(hintSwap(stateOf('.x. xox o..', { turns: 2 }))).toEqual({ a: 3, b: 6 });
    });

    it('skips a swap after which the CPU could place for a point', () => {
        expect(hintSwap(stateOf('oxo x.. ...', { turns: 2 }))).toEqual({ a: 0, b: 3 });
    });

    it('skips a swap after which the CPU could swap for a point', () => {
        expect(hintSwap(stateOf('xox x.. o..', { turns: 2 }))).toEqual({ a: 1, b: 2 });
    });

    it('suggests the only safe swap', () => {
        expect(hintSwap(stateOf('ox. ... ...', { turns: 2 }))).toEqual({ a: 0, b: 1 });
    });

    it('suggests no swap when the CPU could score after every one', () => {
        expect(hintSwap(stateOf('ox. x.. ...', { turns: 2 }))).toBeNull();
    });

    const lastReply: Partial<State> = { first: CPU, turn: PLAYER, turns: 9, lastChance: true, scores: points(2, 3) };

    it('suggests a deciding swap that draws, not one that loses', () => {
        // Swapping cells 0 and 1 ends the game lost; 0 and 3 completes the top row for a draw.
        expect(hintSwap(stateOf('xoo o.. ...', lastReply))).toEqual({ a: 0, b: 3 });
    });

    it('suggests a winning swap even if the board it leaves would let the CPU score', () => {
        // Swapping cells 0 and 1 completes the left column and ends the game; the CPU has no reply.
        const state = stateOf('xo. o.x o.x', { first: CPU, turn: PLAYER, turns: 7, scores: points(2, 0) });
        expect(hintSwap(state)).toEqual({ a: 0, b: 1 });
    });

    it.each([
        ['loses', points(0, 1), null],
        ['draws', points(1, 1), { a: 0, b: 1 }],
    ])('judges a swap on the last turn that %s', (_name, scores, expected) => {
        expect(hintSwap(stateOf('ox. ... ...', { first: CPU, turn: PLAYER, turns: TURN_LIMIT - 1, scores }))).toEqual(expected);
    });

    it('suggests no swap when every deciding one loses', () => {
        expect(hintSwap(stateOf('ox. ... ...', lastReply))).toBeNull();
    });

    it('suggests no swap without one', () => {
        expect(hintSwap(newState())).toBeNull();
    });

    it('shows the tap finger on the first player turn', () => {
        expect(fingerFor(newState(), null, newHintMemory())).toEqual({ kind: 'tap', at: 4 });
    });

    describe('in two-player mode', () => {
        it('shows the tap finger on each side first turn, at the center or the first free cell', () => {
            expect(fingerFor(newState(), null, newHintMemory(), true)).toEqual({ kind: 'tap', at: 4 });
            const crossFirst = stateOf('... .o. ...', { turns: 1, turn: CPU });
            expect(fingerFor(crossFirst, null, newHintMemory(), true)).toEqual({ kind: 'tap', at: 0 });
        });

        it('shows no drag finger once both sides have moved, even when a swap is possible', () => {
            expect(fingerFor(later, null, newHintMemory(), true)).toBeNull();
            expect(fingerFor({ ...later, turn: CPU }, null, { hasSwapped: false, swapHintTurn: null }, true)).toBeNull();
        });

        it('shows no finger while a stone is selected or after the game', () => {
            expect(fingerFor(newState(), 0, newHintMemory(), true)).toBeNull();
            expect(fingerFor({ ...newState(), result: CPU }, null, newHintMemory(), true)).toBeNull();
        });
    });

    const later = stateOf('ox. ... ...', { turns: 2 });
    const drag = { kind: 'drag', from: 0, to: 1 };

    it('shows the drag finger once a swap is possible', () => {
        expect(fingerFor(later, null, newHintMemory())).toEqual(drag);
        expect(fingerFor(later, null, { hasSwapped: false, swapHintTurn: 2 })).toEqual(drag);
    });

    it.each<[string, State, number | null, HintMemory]>([
        ['after its one turn', later, null, { hasSwapped: false, swapHintTurn: 0 }],
        ['after the player has swapped', later, null, { hasSwapped: true, swapHintTurn: null }],
        ['while a stone is selected', later, 0, newHintMemory()],
        ['on the CPU turn', { ...later, turn: CPU }, null, newHintMemory()],
        ['after the game', { ...later, result: CPU }, null, newHintMemory()],
        ['without a swap to show', stateOf('... ... ...', { turns: 2, scores: points(1, 1) }), null, newHintMemory()],
    ])('shows no finger %s', (_, at, selected, memory) => {
        expect(fingerFor(at, selected, memory)).toBeNull();
    });
});

describe('presses', () => {
    const mouse = (button = 0, isDown = true) => ({ wasTouch: false, button, isDown });
    const finger = (isDown = true) => ({ wasTouch: true, button: 0, isDown });

    it('counts a touch and the left mouse button, not the other buttons', () => {
        expect(isPrimaryButton(finger())).toBe(true);
        expect(isPrimaryButton(mouse(0))).toBe(true);
        expect(isPrimaryButton(mouse(2))).toBe(false);
        expect(pressAction(null, mouse(2))).toBe('ignore');
        expect(pressAction(null, mouse(0))).toBe('start');
    });

    it('ignores a second finger while the first one is down', () => {
        expect(pressAction(finger(), finger())).toBe('ignore');
    });

    it('drops a press whose release was lost, for the same pointer or another one', () => {
        const held = mouse();
        expect(pressAction(held, held)).toBe('restart');
        expect(pressAction(mouse(0, false), finger())).toBe('restart');
    });

    it('notices a mouse moving with its button already up', () => {
        expect(releaseWasMissed({ wasTouch: false, leftButtonDown: () => false })).toBe(true);
        expect(releaseWasMissed({ wasTouch: false, leftButtonDown: () => true })).toBe(false);
        expect(releaseWasMissed({ wasTouch: true, leftButtonDown: () => false })).toBe(false);
    });
});

describe('the banned swap-back', () => {
    // Circle on cell 0, cross on cell 1, both of which have just been swapped.
    const banned = () => {
        const state = newState(PLAYER);
        state.board[0] = PLAYER;
        state.board[1] = CPU;
        state.lastSwap = [0, 1];
        return state;
    };

    it('exists only while the two cells still hold stones of different owners', () => {
        expect(bannedPair(banned())).toEqual([0, 1]);
        expect(bannedPair(newState(PLAYER))).toBeNull();
        for (const [a, b] of [[0, CPU], [PLAYER, 0], [PLAYER, PLAYER]] as const) {
            const state = banned();
            state.board[0] = a;
            state.board[1] = b;
            expect(bannedPair(state)).toBeNull();
        }
    });

    it('shakes the pair instead of moving, by drag and by two taps', () => {
        const refused = { selected: null, move: null, shake: [0, 1] };
        expect(resolveRelease(banned(), null, 0, 1)).toStrictEqual(refused);
        expect(resolveRelease(banned(), 0, 1, 1)).toStrictEqual(refused);
        expect(resolveRelease(banned(), 1, 0, 0)).toStrictEqual(refused);
    });

    it('leaves other taps and drags alone', () => {
        const state = banned();
        state.board[3] = CPU;
        expect(resolveRelease(state, 0, 3, 3).shake).toBeUndefined();
        expect(resolveRelease(state, null, 1, 1)).toEqual({ selected: 1, move: null });
        expect(resolveRelease(state, 0, 0, 0)).toEqual({ selected: null, move: null });
        expect(resolveRelease(state, null, 0, 4).shake).toBeUndefined();
    });
});

describe('the banned pair in real games', () => {
    it('is exactly the last swap that only the swap-back rule refuses', () => {
        let seed = 1;
        const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
        let banned = 0;
        let cleared = 0;
        for (let game = 0; game < 500; game++) {
            let state = newState(PLAYER);
            while (!state.result) {
                const moves = legalMoves(state);
                state = applyMove(state, moves[Math.floor(random() * moves.length)]).state;
                const last = state.lastSwap;
                const expected = last && isSwappable({ ...state, lastSwap: null }, last[0], last[1]) ? last : null;
                if (JSON.stringify(bannedPair(state)) !== JSON.stringify(expected)) {
                    expect.fail(`wrong banned pair for ${JSON.stringify(state)}`);
                }
                if (expected) banned++;
                else if (last) cleared++;
            }
        }
        expect(banned).toBeGreaterThan(0);
        expect(cleared).toBeGreaterThan(0);
    });
});

describe('the swap finger against a board-only check', () => {
    const rows = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
    const lineCount = (cells: number[], owner: number) => rows.filter((r) => r.every((i) => cells[i] === owner)).length;
    const adjacent = (a: number, b: number) => Math.abs(a % 3 - b % 3) + Math.abs(Math.floor(a / 3) - Math.floor(b / 3)) === 1;
    const swapped = (cells: number[], a: number, b: number) => {
        const next = cells.slice();
        [next[a], next[b]] = [next[b], next[a]];
        return next;
    };
    const cpuCanScore = (cells: number[]) => {
        const boards: number[][] = [];
        for (let a = 0; a < 9; a++) {
            if (!cells[a]) boards.push(cells.map((c, i) => (i === a ? CPU : c)));
            for (let b = a + 1; b < 9; b++) {
                if (cells[a] && cells[b] && cells[a] !== cells[b] && adjacent(a, b)) boards.push(swapped(cells, a, b));
            }
        }
        return boards.some((next) => lineCount(next, CPU) > 0);
    };

    it('shows the first swap that leaves the CPU without a point', () => {
        let seed = 7;
        const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
        const seen = { shown: 0, none: 0, decided: 0 };
        for (let game = 0; game < 300; game++) {
            let now: State = newState(game % 2 ? CPU : PLAYER);
            while (!now.result) {
                if (now.turn === PLAYER && !now.lastChance && now.turns < 38) {
                    const cells: number[] = now.board;
                    const expected = legalMoves(now).find((move) => {
                        if (move.kind !== 'swap') return false;
                        const next = swapped(cells, move.a, move.b);
                        if (lineCount(next, CPU)) return false;
                        const gained = now.scores[PLAYER] + lineCount(next, PLAYER);
                        // Reaching three ends the game here, or leaves the CPU one reply when the player moved first.
                        if (gained >= 3 && now.first !== PLAYER) {
                            seen.decided++;
                            return true;
                        }
                        const left = next.map((c, i) => (rows.some((r) => r.includes(i) && r.every((j) => next[j] === PLAYER)) ? 0 : c));
                        return !cpuCanScore(left);
                    });
                    const actual = hintSwap(now);
                    if (expected?.kind === 'swap') {
                        expect(actual).toEqual({ a: expected.a, b: expected.b });
                        seen.shown++;
                    } else {
                        expect(actual).toBeNull();
                        seen.none++;
                    }
                }
                const moves = legalMoves(now);
                now = applyMove(now, moves[Math.floor(random() * moves.length)]).state;
            }
        }
        expect(seen.shown).toBeGreaterThan(100);
        expect(seen.none).toBeGreaterThan(100);
        expect(seen.decided).toBeGreaterThan(0);
    });
});
