import { describe, expect, it } from 'vitest';
import { applyMove, CPU, newState, PLAYER, type Owner, type State } from './rules';
import { cpuMoves, isHumanTurn, resultLabel } from './twoPlayer';

const open = (turn: Owner, first: Owner): State => ({
    ...newState(first),
    turn,
    board: newState(first).board,
});

describe('who may act', () => {
    it.each([[PLAYER], [CPU]] as const)('accepts both sides in two-player mode on the %i turn', (turn) => {
        const state = open(turn, PLAYER);
        expect(isHumanTurn(state, true)).toBe(true);
        expect(cpuMoves(state, true)).toBe(false);
    });

    it('accepts only the player on the player turn, and lets the CPU move on the CPU turn', () => {
        const playerTurn = open(PLAYER, PLAYER);
        expect(isHumanTurn(playerTurn, false)).toBe(true);
        expect(cpuMoves(playerTurn, false)).toBe(false);
        const cpuTurn = open(CPU, PLAYER);
        expect(isHumanTurn(cpuTurn, false)).toBe(false);
        expect(cpuMoves(cpuTurn, false)).toBe(true);
    });

    it('takes no input and moves nothing after the game is decided', () => {
        for (const turn of [PLAYER, CPU] as const) {
            const done: State = { ...open(turn, PLAYER), result: 'draw' };
            expect(isHumanTurn(done, true)).toBe(false);
            expect(isHumanTurn(done, false)).toBe(false);
            expect(cpuMoves(done, true)).toBe(false);
            expect(cpuMoves(done, false)).toBe(false);
        }
    });

    it('takes both people turn by turn through a two-player game without a CPU move', () => {
        let state = newState(PLAYER);
        for (const at of [4, 0, 7, 1, 8, 2]) {
            expect(isHumanTurn(state, true)).toBe(true);
            expect(cpuMoves(state, true)).toBe(false);
            state = applyMove(state, { kind: 'place', at }).state;
        }
        // ○ placed 4, 7 and 8; × placed 0, 1 and 2 (top row): × scored a point.
        expect(state.result).toBeNull();
        expect(state.scores).toEqual({ [PLAYER]: 0, [CPU]: 1 });
        expect(state.turns).toBe(6);
        expect(state.turn).toBe(PLAYER);
        expect(isHumanTurn(state, true)).toBe(true);
    });
});

describe('result label', () => {
    it.each([
        ['player wins the CPU game', PLAYER, false, 'WIN'],
        ['CPU wins the CPU game', CPU, false, 'LOSE'],
        ['draw in the CPU game', 'draw', false, 'DRAW'],
        ['circle wins the two-player game', PLAYER, true, 'WIN'],
        ['cross wins the two-player game', CPU, true, 'WIN'],
        ['draw in the two-player game', 'draw', true, 'DRAW'],
    ] as const)('%s', (_name, result, twoPlayer, label) => {
        expect(resultLabel(result, twoPlayer)).toBe(label);
    });
});
