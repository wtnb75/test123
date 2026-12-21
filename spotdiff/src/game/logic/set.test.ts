import { describe, expect, it } from 'vitest';
import { generateStage } from './generate';
import { mulberry32, seedFor } from './random';
import { firstSet, makeStageFor, setAfter } from './set';

describe('firstSet', () => {
    it('starts from set 1 of the date the Title fixed', () => {
        expect(firstSet(20261006)).toEqual({ date: 20261006, setNo: 1, mode: 'still' });
    });
});

describe('setAfter', () => {
    it('moves on to the next set number after a clear, keeping the date', () => {
        expect(setAfter({ date: 20261006, setNo: 1, won: true })).toEqual({ date: 20261006, setNo: 2, mode: 'still' });
        expect(setAfter({ date: 20270101, setNo: 9, won: true })).toEqual({ date: 20270101, setNo: 10, mode: 'still' });
    });

    it('replays the same set number after a game over, keeping the date', () => {
        expect(setAfter({ date: 20261006, setNo: 1, won: false })).toEqual({ date: 20261006, setNo: 1, mode: 'still' });
        expect(setAfter({ date: 20270101, setNo: 7, won: false })).toEqual({ date: 20270101, setNo: 7, mode: 'still' });
    });

    it('goes 1 -> 2 -> 3 over consecutive clears and stays put on a failure in between', () => {
        let cur = firstSet(20261006);
        cur = setAfter({ ...cur, won: true });
        cur = setAfter({ ...cur, won: false });
        cur = setAfter({ ...cur, won: true });
        expect(cur).toEqual({ date: 20261006, setNo: 3, mode: 'still' });
    });
});

describe('makeStageFor', () => {
    it('builds each stage from the seed of its (date, set, stage) triple', () => {
        const make = makeStageFor(20261006, 4);
        for (const stage of [1, 2, 3, 4, 5]) {
            expect(make(stage)).toEqual(generateStage(stage, mulberry32(seedFor(20261006, 4, stage))));
        }
    });

    it('gives the same pictures every time for the same date and set, whatever the call order', () => {
        const a = makeStageFor(20261006, 2);
        const b = makeStageFor(20261006, 2);
        const first = [1, 2, 3, 4, 5].map((s) => a(s));
        const reversed = [5, 4, 3, 2, 1].map((s) => b(s)).reverse();
        expect(reversed).toEqual(first);
    });

    it('gives other pictures for another set number or another date', () => {
        const base = makeStageFor(20261006, 1);
        for (const stage of [1, 2, 3, 4, 5]) {
            expect(makeStageFor(20261006, 2)(stage)).not.toEqual(base(stage));
            expect(makeStageFor(20261007, 1)(stage)).not.toEqual(base(stage));
        }
    });
});

describe('motion mode in the set flow', () => {
    it('keeps the mode from the Title button through every following set', () => {
        let cur = firstSet(20261006, 'motion');
        expect(cur).toEqual({ date: 20261006, setNo: 1, mode: 'motion' });
        cur = setAfter({ ...cur, won: true });
        expect(cur).toEqual({ date: 20261006, setNo: 2, mode: 'motion' });
        cur = setAfter({ ...cur, won: false });
        expect(cur).toEqual({ date: 20261006, setNo: 2, mode: 'motion' });
    });

    it('treats a summary without a mode as still', () => {
        expect(setAfter({ date: 1, setNo: 1, won: true })).toEqual({ date: 1, setNo: 2, mode: 'still' });
    });

    it('builds the same motion stage for the same (date, set, stage) and a different one for another triple', () => {
        const a = makeStageFor(20261006, 3, 'motion')(2);
        expect(makeStageFor(20261006, 3, 'motion')(2)).toEqual(a);
        expect(a.motion).toBeDefined();
        expect(makeStageFor(20261006, 4, 'motion')(2)).not.toEqual(a);
        expect(makeStageFor(20261007, 3, 'motion')(2)).not.toEqual(a);
    });

    it('leaves the still set exactly as it was (no motion data, the default mode)', () => {
        const still = makeStageFor(20261006, 3)(2);
        expect(still.motion).toBeUndefined();
        expect(makeStageFor(20261006, 3, 'still')(2)).toEqual(still);
        expect(still.diffs.every((d) => d.kind !== 'motion')).toBe(true);
    });
});
