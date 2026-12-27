import { PARAMS } from '../params';
import { applyStrike } from './pop';

/**
 * What a strike did: hit a mole, a golden mole, a cat, hit nothing (including a tap on a telegraphing hole), a clock
 * or a bomb. A clock hit (docs/spec/items.md) changes neither the score nor the streak; it adds time, handled by
 * the Scene. A bomb hit (docs/spec/items.md) also changes neither by itself; the Scene sweeps the in-view pops.
 * A golden mole hit (docs/spec/golden-mole.md) scores a fixed bonus and extends the streak like a mole.
 */
export type StrikeOutcome = 'mole' | 'golden' | 'cat' | 'clock' | 'bomb' | 'miss';

/** The score multiplier for a mole hit, from the streak just before that hit. */
export const streakMultiplier = (
    streak: number,
    step: number = PARAMS.streakStep,
    max: number = PARAMS.streakMaxMultiplier,
): number => Math.min(1 + Math.floor(streak / step), max);

/** Whether a hit on a mole or a golden mole: both extend the streak and can announce a new multiplier. */
const isMoleHit = (outcome: StrikeOutcome): boolean => outcome === 'mole' || outcome === 'golden';

/** The streak after a strike: a mole or golden mole hit adds one; a cat hit or a miss starts over. Clock and bomb keep it. */
export const nextStreak = (streak: number, outcome: StrikeOutcome): number => {
    if (outcome === 'clock' || outcome === 'bomb') return streak;
    return isMoleHit(outcome) ? streak + 1 : 0;
};

/**
 * The multiplier to announce once the streak has become `streakAfter`: the new multiplier when this streak
 * value raised it (compared with the value just before), otherwise null.
 */
export const announcedMultiplier = (
    streakAfter: number,
    step: number = PARAMS.streakStep,
    max: number = PARAMS.streakMaxMultiplier,
): number | null => {
    if (streakAfter <= 0) return null;
    const multiplier = streakMultiplier(streakAfter, step, max);
    return multiplier > streakMultiplier(streakAfter - 1, step, max) ? multiplier : null;
};

/** The state after one strike: the new score and streak, the actual score change and the multiplier to announce. */
export interface StrikeResult {
    score: number;
    streak: number;
    applied: number;
    announce: number | null;
}

/**
 * One strike, in the order the rules give: the multiplier comes from the streak just before the hit, then the
 * streak is updated; only a mole or golden mole hit can announce a new multiplier (a golden mole is not multiplied
 * itself, but the streak it extends sets the next mole's multiplier). A miss changes no score.
 */
export const resolveStrike = (score: number, streak: number, outcome: StrikeOutcome): StrikeResult => {
    const after = nextStreak(streak, outcome);
    // only a mole, a golden mole or a cat scores; a miss, a clock hit (adds time in the Scene) and a bomb hit (the
    // Scene sweeps the in-view pops) leave the score alone
    if (outcome === 'miss' || outcome === 'clock' || outcome === 'bomb') return { score, streak: after, applied: 0, announce: null };
    const result = applyStrike(score, outcome, streakMultiplier(streak));
    return {
        score: result.score,
        streak: after,
        applied: result.applied,
        announce: isMoleHit(outcome) ? announcedMultiplier(after) : null,
    };
};
