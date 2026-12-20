import { describe, expect, it } from 'vitest';
import { PARAMS } from '../params';
import { remainingMs } from './run';
import { afterClear, isTargetReached, newRun, runFrom, stageRules, startPlay, timeUpResult } from './stage';
import { resolveStrike } from './streak';

const [first, second] = PARAMS.stages;

describe('stage table', () => {
    it('has two stages that differ only in the cat share, the combo share and the target score', () => {
        expect(PARAMS.stages).toHaveLength(2);
        for (const stage of PARAMS.stages) {
            expect(Object.keys(stage).sort()).toEqual(['comboRate', 'friendRate', 'targetScore']);
        }
    });

    it('keeps the values of before the stages in stage 1', () => {
        expect(first.friendRate).toBe(0.25);
        expect(first.comboRate).toBe(0.2);
        expect(PARAMS.friendRate).toBe(first.friendRate);
        expect(PARAMS.comboRate).toBe(first.comboRate);
    });

    it('asks for more, with more cats and combos, in stage 2', () => {
        expect(second.friendRate).toBeGreaterThan(first.friendRate);
        expect(second.comboRate).toBeGreaterThan(first.comboRate);
        expect(second.targetScore).toBeGreaterThan(first.targetScore);
    });

    it('returns the rules of a stage number, counted from 1', () => {
        expect(stageRules(1)).toBe(first);
        expect(stageRules(2)).toBe(second);
    });
});

describe('isTargetReached', () => {
    it.each([1, 2])('clears stage %i the moment the total score reaches its target', (stage) => {
        const target = stageRules(stage).targetScore;
        expect(isTargetReached(target - 10, stage)).toBe(false);
        expect(isTargetReached(target, stage)).toBe(true);
        expect(isTargetReached(target + 20, stage)).toBe(true);
    });

    it('is reached by the hit that crosses the target', () => {
        const hit = resolveStrike(first.targetScore - 10, 0, 'mole');
        expect(isTargetReached(hit.score, 1)).toBe(true);
    });
});

describe('runFrom', () => {
    it('starts at stage 1 with nothing when the scene gets no run', () => {
        const fresh = { stage: 1, score: 0, streak: 0 };
        expect(newRun()).toEqual(fresh);
        expect(runFrom(undefined)).toEqual(fresh);
        expect(runFrom({})).toEqual(fresh);
    });

    it('keeps the run it is given', () => {
        expect(runFrom({ stage: 2, score: 420, streak: 7 })).toEqual({ stage: 2, score: 420, streak: 7 });
    });
});

describe('afterClear', () => {
    it('goes on to stage 2 with the score and streak carried over', () => {
        expect(afterClear({ stage: 1, score: 420, streak: 7 })).toEqual({
            kind: 'next',
            run: { stage: 2, score: 420, streak: 7 },
        });
    });

    it('is all clear after the last stage', () => {
        expect(afterClear({ stage: 2, score: 900, streak: 3 })).toEqual({
            kind: 'all-clear',
            result: { stage: 2, score: 900, allClear: true },
        });
    });
});

describe('startPlay', () => {
    it('starts stage 2 with a full clock and the carried score and streak', () => {
        const play = startPlay({ stage: 2, score: 420, streak: 7 });
        expect(play).toEqual({ stage: 2, score: 420, streak: 7, elapsedMs: 0, bonusMs: 0 });
        expect(remainingMs(play.elapsedMs, play.bonusMs)).toBe(PARAMS.gameSeconds * 1000);
    });
});

describe('timeUpResult', () => {
    it.each([1, 2])('ends at the result of stage %i without an all clear', (stage) => {
        expect(timeUpResult({ stage, score: 90, streak: 2 })).toEqual({ stage, score: 90, allClear: false });
    });
});
