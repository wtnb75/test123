import { describe, it, expect } from 'vitest';
import { initialStreak, recordStreak } from './streak';

describe('streak', () => {
    it('starts at 0 for both the current streak and the maximum', () => {
        expect(initialStreak()).toEqual({ current: 0, max: 0 });
    });

    it('increments the current streak on a correct answer', () => {
        const s1 = recordStreak(initialStreak(), true);
        expect(s1).toEqual({ current: 1, max: 1 });
        const s2 = recordStreak(s1, true);
        expect(s2).toEqual({ current: 2, max: 2 });
    });

    it('resets the current streak to 0 on a wrong answer and keeps the maximum', () => {
        const s = recordStreak(recordStreak(recordStreak(initialStreak(), true), true), true);
        const afterWrong = recordStreak(s, false);
        expect(afterWrong).toEqual({ current: 0, max: 3 });
    });

    it('keeps the maximum when a later streak is shorter than the earlier maximum', () => {
        let s = initialStreak();
        for (let i = 0; i < 3; i++) s = recordStreak(s, true);
        s = recordStreak(s, false);
        s = recordStreak(s, true);
        s = recordStreak(s, true);
        expect(s).toEqual({ current: 2, max: 3 });
    });

    it('counts the next round from 0', () => {
        let s = initialStreak();
        s = recordStreak(recordStreak(s, true), true);
        expect(s).toEqual({ current: 2, max: 2 });
        const nextRound = initialStreak();
        expect(nextRound).toEqual({ current: 0, max: 0 });
        expect(recordStreak(nextRound, true)).toEqual({ current: 1, max: 1 });
    });

    it('does not modify the state it receives', () => {
        const s = initialStreak();
        recordStreak(s, true);
        expect(s).toEqual({ current: 0, max: 0 });
    });
});
