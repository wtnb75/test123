import { describe, expect, it } from 'vitest';
import {
    HINT_ARM_MS, HINT_COST_MS, OPERATION_POOL, canUseHint, countWinningSequences, evaluateProgress, findHintMove,
    generateProblem, hintMessage, takeHint, type Operation, type TurnSlot,
} from './logic';

const op = (label: string): Operation => OPERATION_POOL.find((o) => o.label === label)!;

// 3 → 14: turn 1 cannot help, so the shortest path is skip, ×3 (9), +5 (14).
const OPTIONS = [
    [op('-1'), op('-2'), op('-5'), op('/3')],
    [op('×3'), op('-1'), op('-2'), op('-5')],
    [op('+5'), op('-1'), op('-2'), op('-5')],
];

const slotsWith = (...selected: (string | null)[]): TurnSlot[] =>
    OPTIONS.map((options, i) => ({ options, selected: selected[i] ? op(selected[i]!) : null }));

describe('findHintMove', () => {
    it('keeps a correct start and points at the later turn', () => {
        // 3, ×3 = 9: only turn 3 is left to change.
        const move = findHintMove(3, 14, slotsWith(null, '×3', null))!;
        expect(move.turnIndex).toBe(2);
        expect(move.operation?.label).toBe('+5');
    });

    it('goes back as far as needed when an early turn is off', () => {
        // 3 - 1 = 2 cannot reach 14 any more, so turn 1 has to go back to skip.
        const move = findHintMove(3, 14, slotsWith('-1', '×3', '+5'))!;
        expect(move).toEqual({ turnIndex: 0, operation: null });
    });

    it('works with every turn skipped', () => {
        const move = findHintMove(3, 14, slotsWith(null, null, null))!;
        expect(move.turnIndex).toBe(1);
        expect(move.operation?.label).toBe('×3');
    });

    it('returns null when the problem cannot be solved', () => {
        expect(findHintMove(3, 1000, slotsWith(null, null, null))).toBeNull();
    });

    it('gives the latest turn to change on generated problems with any selection', () => {
        let seed = 1;
        const rng = () => {
            seed = (seed * 48271) % 2147483647;
            return seed / 2147483647;
        };
        for (let level = 1; level <= 7; level += 1) {
            const problem = generateProblem(level, rng);
            const { initialValue: initial, targetValue: target } = problem;
            for (let trial = 0; trial < 5; trial += 1) {
                const slots = problem.slots.map((slot) => ({
                    options: slot.options,
                    selected: [...slot.options, null][Math.floor(rng() * 5)],
                }));
                if (evaluateProgress(initial, target, slots).won) continue;
                const move = findHintMove(initial, target, slots)!;
                const k = move.turnIndex;
                expect(move.operation).not.toBe(slots[k].selected);

                // Keeping the turns before k and starting with the hint, some later selection wins.
                const before = evaluateProgress(initial, target, slots.slice(0, k)).currentValue;
                const fixed = [move.operation === null ? [] : [move.operation], ...slots.slice(k + 1).map((s) => s.options)];
                const reached = move.operation === null ? before : move.operation.apply(before);
                expect(reached === target || countWinningSequences(reached, target, fixed.slice(1)) > 0).toBe(true);

                // Changing only the turns after k cannot win.
                const kept = evaluateProgress(initial, target, slots.slice(0, k + 1)).currentValue;
                const rest = slots.slice(k + 1).map((s) => s.options);
                expect(countWinningSequences(kept, target, rest)).toBe(0);
            }
        }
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
    const take = (nowMs: number, deadlineMs: number, used: boolean, target = 14) =>
        takeHint({ nowMs, deadlineMs, used, initial: 3, target, slots: slotsWith(null, null, null) });

    it('gives the move and brings the deadline exactly 10 seconds closer', () => {
        const hint = take(2000, 61000, false)!;
        expect(hint.move.turnIndex).toBe(1);
        expect(hint.deadlineMs).toBe(51000);
    });

    it('ignores a press in the first half second of a round (a double tap on the result screen)', () => {
        expect(HINT_ARM_MS).toBe(500);
        expect(take(499, 60000, false)).toBeNull();
        expect(take(500, 60000, false)).not.toBeNull();
    });

    it('gives nothing when used, too late, or without a move to show', () => {
        expect(take(1000, 60000, true)).toBeNull();
        expect(take(50000, 60000, false)).toBeNull();
        expect(take(1000, 60000, false, 1000)).toBeNull();
    });
});

describe('hintMessage', () => {
    it('names the turn and the operation', () => {
        expect(hintMessage({ turnIndex: 0, operation: op('×3') })).toBe('ヒント: 第1手は ×3');
    });

    it('says that the earlier turns are kept', () => {
        expect(hintMessage({ turnIndex: 2, operation: op('+5') })).toBe('ヒント: 第3手は +5（前は維持）');
    });

    it('asks for a skip', () => {
        expect(hintMessage({ turnIndex: 0, operation: null })).toBe('ヒント: 第1手はスキップ');
    });
});
