import { describe, expect, it } from 'vitest';
import {
    HIGH_LEVEL_OPERATION_POOL,
    OPERATION_POOL,
    REVERSE_OPERATION,
    SQUARE_OPERATION,
    SQUARE_RESULT_LIMIT,
    applyOperation,
    countWinningSequences,
    createTurnSlots,
    findHintMove,
    findShortestSolutionFromOptions,
    generateProblem,
    getDifficulty,
    getWinCountRange,
    hintMessage,
    operationPoolForLevel,
    type Operation,
    type TurnSlot,
} from './logic';

const seeded = (seed: number): (() => number) => {
    let a = seed;
    return () => {
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
};

/** Independent oracle for what a label means (never calls op.apply). */
const independentApply = (label: string, value: number): number => {
    if (label === 'x²') {
        const squared = value * value;
        return squared > 999_999 ? value : squared;
    }
    if (label === '⇄') {
        const sign = value < 0 ? -1 : 1;
        return sign * Number(String(Math.abs(value)).split('').reverse().join(''));
    }
    const match = /^([+\-×/])(\d+)$/.exec(label);
    if (!match) throw new Error(`unexpected lateral label ${label}`);
    const amount = Number(match[2]);
    switch (match[1]) {
        case '+':
            return value + amount;
        case '-':
            return value - amount;
        case '×':
            return value * amount;
        default:
            return Math.floor(value / amount);
    }
};

/** Exhaustive count of winning selection sequences (first hit stops, later turns count once). */
const bruteWinCount = (initial: number, target: number, turnOptions: Operation[][]): number => {
    const seen = new Set<string>();
    const walk = (turn: number, value: number, prefix: number[]): void => {
        if (turn === turnOptions.length) return;
        for (let choice = 0; choice <= turnOptions[turn].length; choice += 1) {
            const next = choice < turnOptions[turn].length
                ? independentApply(turnOptions[turn][choice].label, value)
                : value;
            const path = [...prefix, choice];
            if (next === target) seen.add(path.join(','));
            else walk(turn + 1, next, path);
        }
    };
    walk(0, initial, []);
    return seen.size;
};

/** Exhaustive minimum number of turns to reach the target (skip or any option), Infinity if none. */
const bruteFewestTurns = (initial: number, target: number, turnOptions: Operation[][]): number => {
    if (initial === target) return 0;
    let best = Infinity;
    const visit = (turn: number, value: number): void => {
        if (turn >= turnOptions.length) return;
        const nextValues = [value, ...turnOptions[turn].map((op) => independentApply(op.label, value))];
        for (const next of nextValues) {
            if (next === target) best = Math.min(best, turn + 1);
            else visit(turn + 1, next);
        }
    };
    visit(0, initial);
    return best;
};

const labelSet = (slots: TurnSlot[]): Set<string> =>
    new Set(slots.flatMap((slot) => slot.options.map((op) => op.label)));

describe('the new operations', () => {
    it('squares a value, leaving it unchanged when the square would exceed SQUARE_RESULT_LIMIT', () => {
        expect(SQUARE_RESULT_LIMIT).toBe(999_999);
        expect(applyOperation(0, SQUARE_OPERATION)).toBe(0);
        expect(applyOperation(7, SQUARE_OPERATION)).toBe(49);
        expect(applyOperation(-7, SQUARE_OPERATION)).toBe(49);
        expect(applyOperation(999, SQUARE_OPERATION)).toBe(998_001);
        expect(applyOperation(1000, SQUARE_OPERATION)).toBe(1000);
        expect(applyOperation(-1000, SQUARE_OPERATION)).toBe(-1000);
    });

    it('reverses the decimal digits, dropping leading zeros of the result and keeping the sign', () => {
        expect(applyOperation(12, REVERSE_OPERATION)).toBe(21);
        expect(applyOperation(120, REVERSE_OPERATION)).toBe(21);
        expect(applyOperation(7, REVERSE_OPERATION)).toBe(7);
        expect(applyOperation(0, REVERSE_OPERATION)).toBe(0);
        expect(applyOperation(10, REVERSE_OPERATION)).toBe(1);
        expect(applyOperation(-12, REVERSE_OPERATION)).toBe(-21);
        expect(applyOperation(-120, REVERSE_OPERATION)).toBe(-21);
        expect(applyOperation(-7, REVERSE_OPERATION)).toBe(-7);
    });

    it('labels are unique and fit a result-screen button (at most 3 characters)', () => {
        const labels = HIGH_LEVEL_OPERATION_POOL.map((op) => op.label);
        expect(new Set(labels).size).toBe(labels.length);
        expect(Math.max(...labels.map((label) => label.length))).toBeLessThanOrEqual(3);
        expect(SQUARE_OPERATION.label).toBe('x²');
        expect(REVERSE_OPERATION.label).toBe('⇄');
    });

    it('agrees with the independent oracle over values from -1000 to 1000 for every new operation', () => {
        for (const op of [SQUARE_OPERATION, REVERSE_OPERATION]) {
            for (const value of [-1000, -999, -120, -12, -7, -1, 0, 1, 7, 12, 100, 120, 999, 1000, 1234]) {
                expect(op.apply(value), `${op.label} on ${value}`).toBe(independentApply(op.label, value));
            }
        }
    });
});

describe('level operation pools', () => {
    it('Lv.1-4 keep the original 12 operations; Lv.5 and later add x² and ⇄ (14)', () => {
        const basic = OPERATION_POOL.map((op) => op.label);
        const extended = [...basic, 'x²', '⇄'];

        for (const level of [1, 2, 3, 4]) {
            const labels = operationPoolForLevel(level).map((op) => op.label);
            expect(labels, `Lv.${level}`).toEqual(basic);
            expect(labels).not.toContain('x²');
            expect(labels).not.toContain('⇄');
        }
        for (const level of [5, 6, 7, 99]) {
            const labels = operationPoolForLevel(level).map((op) => op.label);
            expect(labels, `Lv.${level}`).toEqual(extended);
            expect(labels).toContain('x²');
            expect(labels).toContain('⇄');
        }
        expect(HIGH_LEVEL_OPERATION_POOL).toHaveLength(14);
        expect(HIGH_LEVEL_OPERATION_POOL).toContain(SQUARE_OPERATION);
        expect(HIGH_LEVEL_OPERATION_POOL).toContain(REVERSE_OPERATION);
    });

    it('generated Lv.1-4 candidates never include x² or ⇄', () => {
        const seen = new Set<string>();
        for (const level of [1, 2, 3, 4]) {
            const rng = seeded(level * 101 + 5);
            for (let n = 0; n < 8; n += 1) {
                const problem = generateProblem(level, rng);
                for (const label of labelSet(problem.slots)) seen.add(label);
            }
        }
        expect(seen.has('x²')).toBe(false);
        expect(seen.has('⇄')).toBe(false);
    });

    it('generated Lv.5-7 candidates do include x² and ⇄', () => {
        const seen = new Set<string>();
        for (const level of [5, 6, 7]) {
            const rng = seeded(level * 211 + 9);
            for (let n = 0; n < 12; n += 1) {
                const problem = generateProblem(level, rng);
                for (const label of labelSet(problem.slots)) seen.add(label);
            }
        }
        expect(seen.has('x²')).toBe(true);
        expect(seen.has('⇄')).toBe(true);
    });
});

describe('new operations against independent brute force', () => {
    const op = (label: string): Operation => {
        const found = HIGH_LEVEL_OPERATION_POOL.find((candidate) => candidate.label === label);
        if (!found) throw new Error(`unknown operation ${label}`);
        return found;
    };
    const turn = (...labels: string[]): Operation[] => labels.map(op);

    it('counts every winning choice separately when x² over the limit leaves the value unchanged', () => {
        // 1000² is over the limit, so x² stays 1000, same as skip; both are distinct winning choices.
        expect(countWinningSequences(1000, 1000, [turn('x²', '+1', '+2', '-1')])).toBe(2);
        expect(countWinningSequences(3, 9, [turn('x²', '+1', '-1', '/2')])).toBe(1);
        expect(countWinningSequences(-3, 9, [turn('x²', '+1', '-1', '/2')])).toBe(1);
        expect(countWinningSequences(12, 21, [turn('⇄', '+1', '-1', '/2')])).toBe(1);
        expect(countWinningSequences(-12, -21, [turn('⇄', '+1', '-1', '/2')])).toBe(1);
    });

    it('countWinningSequences matches exhaustive enumeration on random small problems with the extended pool', () => {
        const rng = seeded(20261226);
        let withNewOps = 0;
        let solvable = 0;
        for (let n = 0; n < 250; n += 1) {
            const turns = 1 + Math.floor(rng() * 4);
            const slots = createTurnSlots(turns, HIGH_LEVEL_OPERATION_POOL, rng);
            const turnOptions = slots.map((slot) => slot.options);
            if (turnOptions.some((options) => options.some((o) => o.label === 'x²' || o.label === '⇄'))) withNewOps += 1;
            const initial = Math.floor(rng() * 260) - 30;
            let target = Math.floor(rng() * 700) - 50;
            if (rng() < 0.5) {
                target = initial;
                for (const options of turnOptions) {
                    if (rng() < 0.8) {
                        target = independentApply(options[Math.floor(rng() * options.length)].label, target);
                    }
                }
            }
            const expected = bruteWinCount(initial, target, turnOptions);
            expect(countWinningSequences(initial, target, turnOptions), `case ${n} ${initial}->${target}`).toBe(expected);
            if (expected > 0) solvable += 1;
        }
        expect(withNewOps).toBeGreaterThan(150);
        expect(solvable).toBeGreaterThan(20);
    });

    it('findShortestSolutionFromOptions matches the brute-force minimum turn count on random extended problems', () => {
        const rng = seeded(424242);
        let solved = 0;
        for (let n = 0; n < 250; n += 1) {
            const turns = 1 + Math.floor(rng() * 4);
            const slots = createTurnSlots(turns, HIGH_LEVEL_OPERATION_POOL, rng);
            const turnOptions = slots.map((slot) => slot.options);
            const initial = Math.floor(rng() * 260) - 30;
            const target = Math.floor(rng() * 700) - 50;
            const minimum = bruteFewestTurns(initial, target, turnOptions);
            const path = findShortestSolutionFromOptions(initial, target, turnOptions);
            const where = `case ${n} ${initial}->${target}`;
            if (minimum === Infinity) {
                expect(path, where).toBeNull();
                continue;
            }
            solved += 1;
            expect(path, where).not.toBeNull();
            expect(path!.length, where).toBe(minimum);
            let value = initial;
            path!.forEach((entry, index) => {
                expect(entry.options, `${where} turn ${index}`).toEqual(turnOptions[index]);
                if (entry.operation === null) {
                    expect(entry.resultValue, `${where} skip at ${index}`).toBe(value);
                } else {
                    expect(turnOptions[index], `${where} op at ${index}`).toContain(entry.operation);
                    const expected = independentApply(entry.operation.label, value);
                    expect(entry.resultValue, `${where} value at ${index}`).toBe(expected);
                    value = expected;
                }
            });
            expect(value, `${where} ends on target`).toBe(target);
        }
        expect(solved).toBeGreaterThan(20);
    });

    it('generated Lv.5-7 problems containing the new operations have valid and shortest model answers', () => {
        for (const level of [5, 6, 7]) {
            const rng = seeded(level * 1009 + 7);
            let chosen = null;
            for (let n = 0; n < 40 && chosen === null; n += 1) {
                const candidate = generateProblem(level, rng);
                const labels = labelSet(candidate.slots);
                if (labels.has('x²') && labels.has('⇄')) chosen = candidate;
            }
            expect(chosen, `Lv.${level} problem with x² and ⇄`).not.toBeNull();
            const problem = chosen!;
            const turnOptions = problem.slots.map((slot) => slot.options);
            const minimum = bruteFewestTurns(problem.initialValue, problem.targetValue, turnOptions);
            expect(problem.shortestPath.length, `Lv.${level} shortest length`).toBe(minimum);
            let value = problem.initialValue;
            problem.shortestPath.forEach((entry, index) => {
                expect(entry.options, `Lv.${level} turn ${index}`).toEqual(turnOptions[index]);
                if (entry.operation === null) {
                    expect(entry.resultValue).toBe(value);
                } else {
                    const expected = independentApply(entry.operation.label, value);
                    expect(entry.resultValue).toBe(expected);
                    value = expected;
                }
            });
            expect(value, `Lv.${level} model answer reaches target`).toBe(problem.targetValue);
            // One of the generated problems also agrees on the full win count with exhaustive enumeration.
            if (level === 7) {
                expect(countWinningSequences(problem.initialValue, problem.targetValue, turnOptions))
                    .toBe(bruteWinCount(problem.initialValue, problem.targetValue, turnOptions));
            }
        }
    });

    it('findHintMove agrees with the independent oracle on generated problems with the new operations', () => {
        for (const level of [5, 6, 7]) {
            const rng = seeded(level * 77 + 3);
            const problem = generateProblem(level, rng);
            const turnOptions = problem.slots.map((slot) => slot.options);
            const n = turnOptions.length;
            for (let trial = 0; trial < 12; trial += 1) {
                const slots: TurnSlot[] = problem.slots.map((slot) => ({
                    options: slot.options,
                    selected: [...slot.options, null][Math.floor(rng() * 5)],
                }));
                const values = [problem.initialValue];
                for (let i = 0; i < n; i += 1) {
                    const last = values[values.length - 1];
                    const selected = slots[i].selected;
                    values.push(selected === null ? last : independentApply(selected.label, last));
                }
                const won = values.includes(problem.targetValue);
                const move = findHintMove(problem.initialValue, problem.targetValue, slots);
                if (won) continue;

                let expectedTurn = -1;
                for (let k = n - 1; k >= 0; k -= 1) {
                    const min = bruteFewestTurns(values[k], problem.targetValue, turnOptions.slice(k));
                    if (min !== Infinity && min > 0) {
                        expectedTurn = k;
                        break;
                    }
                }
                expect(move, `Lv.${level} trial ${trial}`).not.toBeNull();
                expect(move!.turnIndex, `Lv.${level} trial ${trial} turn`).toBe(expectedTurn);

                const k = move!.turnIndex;
                const current = slots[k].selected;
                const shown = move!.operation;
                // Shown content always differs from the current selection.
                expect(shown === null ? current !== null : current?.label !== shown.label).toBe(true);
                if (shown !== null) expect(turnOptions[k]).toContain(shown);

                // Keeping earlier selections and taking the shown operation at turn k can still win.
                const before = values[k];
                const afterShown = shown === null ? before : independentApply(shown.label, before);
                expect(
                    afterShown === problem.targetValue
                    || bruteWinCount(afterShown, problem.targetValue, turnOptions.slice(k + 1)) > 0,
                ).toBe(true);

                // Changing only turns after k (keeping k as it is) cannot win.
                let lostValue = before;
                if (current !== null) lostValue = independentApply(current.label, before);
                expect(bruteWinCount(lostValue, problem.targetValue, turnOptions.slice(k + 1))).toBe(0);

                // The shown operation is on an earliest-turn path from turn k.
                const remaining = bruteFewestTurns(before, problem.targetValue, turnOptions.slice(k));
                const afterRemaining = afterShown === problem.targetValue
                    ? 0
                    : bruteFewestTurns(afterShown, problem.targetValue, turnOptions.slice(k + 1));
                expect(afterRemaining === Infinity ? Infinity : 1 + afterRemaining).toBe(remaining);
            }
        }
    });

    it('hint messages name the new operations', () => {
        const options = [op('x²'), op('+1'), op('-1'), op('/2')];
        expect(findHintMove(3, 9, [{ options, selected: null }])).toEqual({ turnIndex: 0, operation: SQUARE_OPERATION });
        expect(hintMessage({ turnIndex: 0, operation: op('x²') })).toBe('ヒント: 第1手は x²');

        const reverseOptions = [op('⇄'), op('+1'), op('-1'), op('/2')];
        expect(findHintMove(12, 21, [{ options: reverseOptions, selected: null }]))
            .toEqual({ turnIndex: 0, operation: REVERSE_OPERATION });
        expect(hintMessage({ turnIndex: 0, operation: op('⇄') })).toBe('ヒント: 第1手は ⇄');
    });
});

describe('generateProblem for Lv.5-7 with the extended pool', () => {
    it('with fixed seeds, at least 95% of generated problems land in the win-count range of the level', () => {
        for (const level of [5, 6, 7]) {
            const rng = seeded(level * 31000 + 11);
            const diff = getDifficulty(level);
            const range = getWinCountRange(level);
            const total = 100;
            let inRange = 0;
            for (let n = 0; n < total; n += 1) {
                const problem = generateProblem(level, rng);
                expect(problem.slots).toHaveLength(diff.maxTurns);
                expect(problem.initialValue).toBeGreaterThanOrEqual(diff.initialValueMin);
                expect(problem.initialValue).toBeLessThanOrEqual(diff.initialValueMax);
                expect(problem.targetValue).toBeGreaterThanOrEqual(diff.targetMin);
                expect(problem.targetValue).toBeLessThanOrEqual(diff.targetMax);
                const count = countWinningSequences(problem.initialValue, problem.targetValue, problem.slots.map((s) => s.options));
                if (count >= range.min && count <= range.max) inRange += 1;

                let value = problem.initialValue;
                problem.shortestPath.forEach((entry, turn) => {
                    expect(entry.options).toEqual(problem.slots[turn].options);
                    if (entry.operation === null) {
                        expect(entry.resultValue).toBe(value);
                    } else {
                        expect(problem.slots[turn].options).toContain(entry.operation);
                        const expected = independentApply(entry.operation.label, value);
                        expect(entry.resultValue).toBe(expected);
                        value = expected;
                    }
                });
                expect(value, `Lv.${level} problem ${n} model answer reaches the target`).toBe(problem.targetValue);
            }
            expect(inRange / total, `Lv.${level} in-range ratio`).toBeGreaterThanOrEqual(0.95);
        }
    });
});
