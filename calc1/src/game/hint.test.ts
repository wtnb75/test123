import { describe, expect, it } from 'vitest';
import {
    HINT_ARM_MS, HINT_COST_MS, OPERATION_POOL, canUseHint, evaluateProgress, findShortestSolutionFromOptions, firstWinningMove,
    generateProblem, hintMessage, takeHint, type Operation, type TurnSlot,
} from './logic';

const op = (label: string): Operation => OPERATION_POOL.find((o) => o.label === label)!;

// 3 → 14: turn 1 cannot help, so the shortest path is skip, ×3 (9), +5 (14).
const OPTIONS = [
    [op('-1'), op('-2'), op('-5'), op('/3')],
    [op('×3'), op('-1'), op('-2'), op('-5')],
    [op('+5'), op('-1'), op('-2'), op('-5')],
];

describe('firstWinningMove', () => {
    it('returns the first non-skip move of a path that starts with a skip', () => {
        const path = findShortestSolutionFromOptions(3, 14, OPTIONS)!;
        expect(path[0].operation).toBeNull();

        const move = firstWinningMove(path)!;
        expect(move.turnIndex).toBe(1);
        expect(move.operation.label).toBe('×3');

        const slots: TurnSlot[] = OPTIONS.map((options, i) => ({ options, selected: path[i]?.operation ?? null }));
        expect(evaluateProgress(3, 14, slots).won).toBe(true);
    });

    it('returns null when the path has no move', () => {
        expect(firstWinningMove([])).toBeNull();
    });

    it('points at an offered operation that lies on a winning line of a generated problem', () => {
        let seed = 1;
        const rng = () => {
            seed = (seed * 48271) % 2147483647;
            return seed / 2147483647;
        };
        const problem = generateProblem(5, rng);
        const move = firstWinningMove(problem.shortestPath)!;
        expect(problem.slots[move.turnIndex].options).toContain(move.operation);

        const slots = problem.slots.map((slot, i) => ({ ...slot, selected: problem.shortestPath[i]?.operation ?? null }));
        expect(slots[move.turnIndex].selected).toBe(move.operation);
        expect(slots.slice(0, move.turnIndex).every((slot) => slot.selected === null)).toBe(true);
        expect(evaluateProgress(problem.initialValue, problem.targetValue, slots).won).toBe(true);
    });
});

describe('canUseHint', () => {
    it('costs 10 seconds', () => {
        expect(HINT_COST_MS).toBe(10000);
    });

    it('is available only while more than 10 seconds are left', () => {
        expect(canUseHint(10001, false)).toBe(true);
        expect(canUseHint(10000, false)).toBe(false);
        expect(canUseHint(0, false)).toBe(false);
    });

    it('is not available a second time in the same round', () => {
        expect(canUseHint(60000, true)).toBe(false);
    });
});

describe('takeHint', () => {
    const path = () => findShortestSolutionFromOptions(3, 14, OPTIONS)!;

    it('gives the move and brings the deadline exactly 10 seconds closer', () => {
        const hint = takeHint({ nowMs: 2000, deadlineMs: 61000, used: false, path: path() })!;
        expect(hint.move.turnIndex).toBe(1);
        expect(hint.deadlineMs).toBe(51000);
    });

    it('ignores a press in the first half second of a round (a double tap on the result screen)', () => {
        expect(HINT_ARM_MS).toBe(500);
        expect(takeHint({ nowMs: 499, deadlineMs: 60000, used: false, path: path() })).toBeNull();
        expect(takeHint({ nowMs: 500, deadlineMs: 60000, used: false, path: path() })).not.toBeNull();
    });

    it('gives nothing when used, too late, or without a move to show', () => {
        expect(takeHint({ nowMs: 1000, deadlineMs: 60000, used: true, path: path() })).toBeNull();
        expect(takeHint({ nowMs: 50000, deadlineMs: 60000, used: false, path: path() })).toBeNull();
        expect(takeHint({ nowMs: 1000, deadlineMs: 60000, used: false, path: [] })).toBeNull();
    });
});

describe('hintMessage', () => {
    it('names the turn and the operation', () => {
        expect(hintMessage({ turnIndex: 0, operation: op('×3') })).toBe('ヒント: 第1手は ×3');
    });

    it('says that the earlier turns are skipped', () => {
        expect(hintMessage({ turnIndex: 2, operation: op('+5') })).toBe('ヒント: 第3手は +5（前はスキップ）');
    });
});
